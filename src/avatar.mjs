import { avatarSize, validAvatar } from './identity.mjs'

const maxBytes = 5 * 1024 * 1024
const invalid = () => { throw new Error('请选择有效的 PNG、JPEG 或 WebP 图片') }

// Inspect dimensions before decoding. Never interpret an SVG, a document, a
// path, or a URL as an avatar. Browser image orientation is applied on decode.
export function checkImage(buffer) {
  const b=new Uint8Array(buffer)
  if(!b.length || b.length>maxBytes) throw new Error('请选择 5 MiB 以内的图片')
  const str=(at,n)=>String.fromCharCode(...b.subarray(at,at+n))
  const be=i=>b[i]*256+b[i+1]
  const le=i=>b[i]+256*b[i+1]
  const le24=i=>le(i)+65536*b[i+2]
  let w,h
  if(str(0,8)==='\x89PNG\r\n\x1a\n' && str(12,4)==='IHDR') {
    w=be(16)*65536+be(18)
    h=be(20)*65536+be(22)
  } else if(str(0,3)==='\xff\xd8\xff') {
    for(let i=2;i+8<b.length;) {
      if(b[i++]!==255) invalid()
      while(b[i]===255) i++
      const type=b[i++]
      if(type===0xda || type===0xd9) break
      if(type===0x01 || (type>=0xd0 && type<=0xd7)) continue
      const size=be(i)
      if(size<2 || i+size>b.length) invalid()
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(type)) {
        h=be(i+3);w=be(i+5); break
      }
      i+=size
    }
  } else if(str(0,4)==='RIFF' && str(8,4)==='WEBP') {
    const type=str(12,4)
    if(type==='VP8X') {w=le24(24)+1;h=le24(27)+1}
    else if(type==='VP8L' && b[20]===0x2f) {w=(le(21)&16383)+1;h=((le24(22)>>6)&16383)+1}
    else if(type==='VP8 ' && str(23,3)==='\x9d\x01\x2a') {w=le(26)&16383;h=le(28)&16383}
  }
  if(!w||!h) invalid()
  if(w*h>25000000 || Math.max(w,h)>10000) throw new Error('图片分辨率过高，请先裁成 2500 万像素以内的头像')
  return {w,h}
}

export async function readAvatar(file) {
  if(!file || !file.size || file.size>maxBytes) throw new Error('请选择 5 MiB 以内的图片')
  checkImage(await file.arrayBuffer())
  let bitmap
  try { bitmap=await createImageBitmap(file) } catch { invalid() }
  try {
    const {width:w,height:h}=bitmap
    const side=Math.min(w,h), size=avatarSize
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=size
    const c=canvas.getContext('2d')
    c.imageSmoothingQuality='high'
    c.drawImage(bitmap,(w-side)/2,(h-side)/2,side,side,0,0,size,size)
    const bytes=c.getImageData(0,0,size,size).data
    let pixels=''
    for(let i=0;i<bytes.length;i+=4096) pixels+=String.fromCharCode(...bytes.subarray(i,i+4096))
    return {pixels:btoa(pixels)}
  } finally { bitmap.close() }
}

export function drawAvatars(root,seats,preview) {
  for(const canvas of root.querySelectorAll('canvas[data-avatar]')) {
    const key=canvas.dataset.avatar
    const avatar=key==='preview'?preview:seats?.find(s=>s.role===key)?.avatar
    if(!avatar?.pixels || !validAvatar(avatar)) continue
    const data=Uint8ClampedArray.from(atob(avatar.pixels),ch=>ch.charCodeAt(0))
    canvas.getContext('2d').putImageData(new ImageData(data,avatarSize,avatarSize),0,0)
  }
}
