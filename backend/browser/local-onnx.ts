import {InferenceSession,Tensor,env} from 'onnxruntime-web/wasm'
import wasmURL from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

env.wasm.numThreads=1
env.wasm.wasmPaths={wasm:new URL(wasmURL,location.href).href}
export {InferenceSession}
export const ints=(data:Int16Array|number[],dims:number[])=>new Tensor('int64',BigInt64Array.from(data,BigInt),dims)
export const floats=(data:Float32Array|number[],dims:number[])=>new Tensor('float32',data instanceof Float32Array?data:Float32Array.from(data),dims)
