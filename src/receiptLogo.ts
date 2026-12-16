export async function loadReceiptLogo(url?:string) {
  if(!url) return
  try {
    const response=await fetch(url,{signal:AbortSignal.timeout(4000)})
    if(!response.ok) return
    const source=await response.blob()
    if(source.size>2097152) return
    const image=await createImageBitmap(source)
    try {
      const scale=Math.min(1,480/image.width,180/image.height)
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(image.width*scale))
      canvas.height=Math.max(1,Math.round(image.height*scale))
      const context=canvas.getContext('2d')
      if(!context) return
      context.drawImage(image,0,0,canvas.width,canvas.height)
      const png=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
      if(png) return new Uint8Array(await png.arrayBuffer())
    } finally {
      image.close()
    }
  } catch {
    return undefined
  }
}
