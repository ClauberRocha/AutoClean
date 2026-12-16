export const documentPattern=/^(?:[0-9]{11}|[A-Z0-9]{12}[0-9]{2})$/

export function documentCharacters(value:string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g,'')
}

export function formatCustomerDocument(value:string) {
  const chars=documentCharacters(value).slice(0,14)
  const cnpj=chars.length>11 || /[A-Z]/.test(chars)
  const sizes=cnpj?[2,3,3,4,2]:[3,3,3,2]
  const separators=cnpj?['','.','.','/','-']:['','.','.','-']
  let start=0
  return sizes.map((size,index)=>{
    const part=chars.slice(start,start+size)
    start+=size
    return part ? separators[index]+part : ''
  }).join('')
}
