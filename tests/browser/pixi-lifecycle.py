"""Check the actual renderer across context loss, room unmount, reduced motion and unsupported WebGL."""
import json
from pathlib import Path
import runpy, sys, subprocess
from playwright.sync_api import expect, sync_playwright

origin=sys.argv[1].rstrip("/")
root=Path.cwd()
exe=runpy.run_path(str(root/"tests/browser/live-table.py"))["browser_path"]()
with subprocess.Popen(["node","--import","tsx","tests/browser/target-room.ts"],cwd=root,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding="utf-8") as proc, sync_playwright() as pw:
    def room(**op):
        proc.stdin.write(json.dumps(op)+"\n")
        proc.stdin.flush()
        return json.loads(proc.stdout.readline())["room"]
    room(op="reset",size=8,scenario="chainFire")
    with pw.chromium.launch(executable_path=exe,args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"]) as browser:
        for mode in ["gpu","reduce","no-context"]:
            context=browser.new_context(viewport={"width":1280,"height":720},reduced_motion="reduce" if mode=="reduce" else "no-preference",device_scale_factor=1.25)
            page=context.new_page()
            errors=[]
            page.on("pageerror",lambda err:errors.append(str(err)))
            if mode=="no-context":
                page.add_init_script("""const get=HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext=function(name,...rest){
                return /webgl|webgpu/.test(name)?null:get.call(this,name,...rest)}""")
            page.route("**/api/table",lambda route:route.fulfill(json={"room":room(op="state",seat=-1)}))
            page.goto(origin+"/?room=TARGET")
            arena=page.locator(".round-stage")
            expect(arena).to_have_attribute("data-pixi-state",{"gpu":"ready","reduce":"reduced","no-context":"unavailable"}[mode],timeout=30000)
            expect(page.locator(".round-seat")).to_have_count(8)
            if mode=="gpu":
                canvas=page.locator("canvas[data-pixi-layer=foreground]")
                expect(canvas).to_be_visible()
                assert canvas.evaluate("e=>Math.abs(e.width-e.clientWidth*1.25)<=2 && getComputedStyle(e).pointerEvents==='none'")
                page.evaluate("""()=>{const el=document.querySelector('canvas[data-pixi-layer=foreground]');
                  const gl=el.getContext('webgl2')||el.getContext('webgl');
                  window.lostCtx=gl.getExtension('WEBGL_lose_context');window.lostCtx.loseContext()}""")
                expect(arena).to_have_attribute("data-pixi-state","lost")
                expect(page.locator(".round-seat").first).to_be_visible()
                page.wait_for_timeout(450)
                page.evaluate("lostCtx.restoreContext()")
                expect(arena).to_have_attribute("data-pixi-state","ready")
                page.evaluate("""()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});
                    document.dispatchEvent(new Event('visibilitychange'))}""")
                expect(canvas).to_have_attribute("data-ticker","stopped")
                page.evaluate("""()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}""")
                expect(canvas).to_have_attribute("data-ticker","running")
                page.emulate_media(reduced_motion="reduce")
                expect(arena).to_have_attribute("data-pixi-state","reduced")
                expect(page.locator("canvas[data-pixi-layer]")).to_have_count(0)
                page.emulate_media(reduced_motion="no-preference")
                expect(arena).to_have_attribute("data-pixi-state","ready")
                expect(page.locator("canvas[data-pixi-layer]")).to_have_count(2)
            else:
                expect(page.locator("canvas[data-pixi-layer]")).to_have_count(0)
            page.locator(".round-seat").first.click()
            expect(page.get_by_role("dialog").first).to_be_visible()
            page.keyboard.press("Escape")
            if mode=="gpu":
                page.get_by_role("button",name="房间操作").click()
                page.get_by_role("button",name="返回大厅",exact=True).click()
                expect(page.locator("canvas[data-pixi-layer]")).to_have_count(0)
                expect(page.get_by_role("button",name="试看特效")).to_be_visible()
            assert not errors,errors
            print(mode,"PASS",flush=True)
            context.close()

