export async function api<T>(path:string,data?:unknown,method=data===undefined?'GET':'POST'):Promise<T>{
  const response=await fetch('/api/'+path,{
    method,credentials:'same-origin',cache:'no-store',
    headers:data===undefined?{}:{'Content-Type':'application/json'},
    body:data===undefined?undefined:JSON.stringify(data),
  })
  const value=await response.json() as {error?:string}
  if(!response.ok)throw Error(value.error||'请求失败，请稍后重试。')
  return value as T
}
