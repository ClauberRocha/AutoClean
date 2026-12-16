import { digits, money } from '../data'

export function MoneyInput({label,value,onChange,disabled=false}:{
  label:string;value:number;onChange:(cents:number)=>void;disabled?:boolean
}) {
  return <label className="label">{label}
    <input className="field" type="text" inputMode="numeric" placeholder={money(0)}
      value={value ? money(value/100) : ''} disabled={disabled}
      onChange={event=>{
        const input=Number(digits(event.currentTarget.value))
        if(input<=999999999999) onChange(input)
      }}/>
  </label>
}
