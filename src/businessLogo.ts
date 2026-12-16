import { db, result } from './data'

export const logoFormats = 'image/png,image/jpeg,image/webp'
export const logoFileError = 'Escolha PNG, JPEG ou WebP de até 2 MB.'

export function isLogoFile(file:File) {
  return logoFormats.split(',').includes(file.type) && file.size<=2097152
}

export async function uploadBusinessLogo(userId:string,file:File) {
  const path=`${userId}/${crypto.randomUUID()}.${file.type.split('/')[1]}`
  await result(db.storage.from('logos').upload(path,file))
  return {path,url:db.storage.from('logos').getPublicUrl(path).data.publicUrl}
}
