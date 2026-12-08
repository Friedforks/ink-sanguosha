"""Open the in-game tools panel through the same controls as a player."""
from playwright.sync_api import expect


def open_tools(page, section):
    panel = page.get_by_role("dialog", name="牌桌工具")
    if not panel.is_visible():
        page.get_by_role("button", name="牌桌工具", exact=True).click()
    panel.get_by_role("button", name=section, exact=True).click()
    return panel


def close_tools(page):
    panel = page.get_by_role("dialog", name="牌桌工具")
    panel.get_by_role("button", name="关闭牌桌工具").click()
    expect(panel).not_to_be_visible()

