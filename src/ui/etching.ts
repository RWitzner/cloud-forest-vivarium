/** All marks are drawn in exhibit coordinates. No icon fonts. */
const strokes: Record<string,string>={
  sun:`<circle cx="12" cy="12" r="4.65"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1m0-15.6-2.1 2.1M6.3 17.7l-2.1 2.1"/>`,
  dawn:`<path d="M1.5 16h21M4 20h16M6.25 16a5.75 5.75 0 0 1 11.5 0M3.3 7l2.4 2.25M20.7 7l-2.4 2.25M12 7V1.6m-2.26 2.3L12 1.6l2.26 2.3"/>`,
  dusk:`<path d="M1.5 16h21M4 20h16M6.25 16a5.75 5.75 0 0 1 11.5 0M3.3 7l2.4 2.25M20.7 7l-2.4 2.25M12 7V1.6M9.74 4.7 12 7l2.26-2.3"/>`,
  moon:`<path d="M20.8 14.66A9.53 9.53 0 0 1 9.14 2.79a9.51 9.51 0 1 0 11.66 11.87Z"/><path d="M17 3.64v5.28m-2.64-2.64h5.28"/>`,
  temperature:`<path d="M14.4 13.45V4.7a2.9 2.9 0 0 0-5.8 0v8.75a4.8 4.8 0 1 0 5.8 0ZM11.5 8v9"/><circle cx="11.5" cy="17" r="1.5" fill="currentColor"/>`,
  drop:`<path d="M12 2C10 6 4.9 11.15 4.9 14.83a7.1 7.1 0 0 0 14.2 0C19.1 11.15 14 6 12 2Z"/><path d="M8.2 15a3.58 3.58 0 0 0 2.23 3.31"/>`,
  pause:`<path stroke-width="2.6" d="M8.5 5.5v13m7-13v13"/>`,
  play:`<path d="M6.4 4.4a.62.62 0 0 1 .95-.53l12.38 7.56a.66.66 0 0 1 0 1.13L7.35 20.13a.62.62 0 0 1-.95-.53Z"/>`,
  stop:`<rect x="5.6" y="5.6" width="12.8" height="12.8" rx="1.75" fill="currentColor"/>`,
  find:`<path d="M2.5 8V5a2.5 2.5 0 0 1 2.5-2.5h3m8 0h3A2.5 2.5 0 0 1 21.5 5v3m0 8v3a2.5 2.5 0 0 1-2.5 2.5h-3m-8 0H5A2.5 2.5 0 0 1 2.5 19v-3"/><circle cx="12" cy="12" r="4.6"/>`,
  sliders:`<path d="M2 7h3m5.4 0H22M2 17h11.6m5.4 0h3"/><circle cx="7.7" cy="7" r="2.7"/><circle cx="16.3" cy="17" r="2.7"/>`,
  journal:`<path d="M2 4.52c3.84-.91 7.13-.41 10 1.46 2.87-1.87 6.16-2.37 10-1.46v14.6c-3.84-.91-7.13-.41-10 1.46-2.87-1.87-6.16-2.37-10-1.46ZM12 5.98v14.6"/>`,
  expand:`<path d="M8.3 3.05H3.05V8.3m12.65-5.25h5.25V8.3M3.05 15.7v5.25H8.3m7.4 0h5.25V15.7"/>`,
  collapse:`<path d="M2.6 8.3h5.7V2.6m7.4 0v5.7h5.7m0 7.4h-5.7v5.7m-7.4 0v-5.7H2.6"/>`,
  mouse:`<rect x="5.5" y="1.5" width="13" height="21" rx="6.5"/><path d="M12 6v3.7"/>`,
  close:`<path d="m6 6 12 12M6 18 18 6"/>`,
  up:`<path d="m5 15.5 7-7 7 7"/>`,
  prev:`<path d="m15 5-7 7 7 7"/>`,
  next:`<path d="m9 5 7 7-7 7"/>`,
  back:`<path d="M3 12h18M10 5l-7 7 7 7"/>`,
  check:`<path d="m4 12.5 5 5 11-11"/>`,
  home:`<rect x="2" y="4.3" width="20" height="14.1" rx="1.4"/><path d="M3.8 21h16.4"/>`,
  canopy:`<path d="M12 22V10m0 4c.2-6 2-8.5 9.6-10.1-.1 7.24-2.61 10-9.6 10.1Zm0 4C6.5 18 3.54 15.3 2 9.2c4.94 0 10 1.3 10 8.8Zm-.35-7.2c-2-2.4-2-5.45-.48-8.9 2 1.35 3.2 4.2 2.65 6.7"/>`,
  water:`<path d="M2 4h8.5c2.37 0 4.5 1.2 4.5 4v7m-13-7h6c1.78 0 3 .94 3 2.8V17m-4-5v3m12-5v2M2 20q2.5-2.8 5-1t5 0 5 0 5 0"/>`,
  floor:`<path d="M3 20Q11 19 18 8M6.4 18C2 4 15 6 21 3c-1 12-4 17-14.6 15ZM11 15v-4m3 1 3-.8"/>`,
  soil:`<path d="M1 5q5-2 11 0t11 0M2 14q3-5 8 0c5 5 4-5 12-1.5M2 19h2m4 2h2m4-1h1.7m3-2h3M5 8.8h1.3m9.2.6H17"/>`,
  nest:`<path d="M1 4.7q5-1.6 10 .2t12-.4M9 4.4v4l4 4.1 3-.1m-4.1-.9-3.1 3.8m-1.9-4c-2.9-.3-4.5-2.4-3-3.7 1.8-1.6 7.6.1 6 2.4-.5.9-1.5 1.3-3 1.3Zm11-.8c-3.6.2-5 4.3-1.4 4.6 4.4.4 7.4-5.3 1.4-4.6ZM4.4 19c-.2-3.6 5-5.5 7.7-3.2 4.2 3.5-7.5 7.3-7.7 3.2ZM17 19h2" stroke-width="1.38"/>`,
  ant:`<g transform="rotate(32 12 12)" stroke-width="1.36"><path d="M11 4 9 2l-2 .4M13 4l2-2 2 .4M9.6 7.2c-.9-3.8 5.2-4.5 4.9-.3-.1 3.2-4.3 3.1-4.9.3ZM10.8 10.1c1.4-2 3.5-.3 2.5 3.1-.6 2-3.6 1.1-2.5-3.1ZM12 14.6v1.1m.2 5.8c-3.3-.1-4.3-6.1-.3-6.1 3.7-.1 3.7 6.1.3 6.1Z"/><path d="m10.5 10-3-1-2-4m5 7-4-.7-2.7 2.8m6.8-.8-3.3 2.1-.6 4.9M13.5 10l3-1 2-4m-5 7 4-.7 2.7 2.8m-6.8-.8 3.3 2.1.6 4.9"/></g>`,
  rain:`<path d="M5 15a4.5 4.5 0 0 1-.12-8.88A6.2 6.2 0 0 1 16.8 7a4 4 0 0 1 2.1 7.85M12.7 14l-2.1 7.2m-2.5-7.3L6.6 19m10.5-5.1L15.6 19"/>`,
  fig:`<path d="M12.8 2c-2.1 5.6-7.5 6-8.7 11.3C3 18.3 6.19 22 12 22s9.2-3.4 7.9-8.7C19 9 13.12 8.1 12.8 2ZM8 13c-1 1.7-.64 4.3 1.87 5.12M14 4q3.5-3 7 0-3.4 3.8-7 0Z"/>`,
  frog:`<path d="M3 13q1-6 9-6 1-2 3.4-2 2.5 0 3.6 3.5 3.5 1.64 3 3.15-1 1.71-6.9 2.35L14 17l3 2h3M7 16Q2 12 2 17q2 2 6 0l-2-5q3-5 7 2l-5 3.5 3 1.5m5-7 5-.5"/><circle fill="currentColor" cx="15.8" cy="8.24" r=".8"/>`,
  butterfly:`<path d="M12 10C3-.9.4 2.85 2 9c.4 1.7 2.42 3 4 3.1C1.5 16 6.23 25.2 12 15c5.77 10.2 10.5 1 6-2.9 1.58-.1 3.6-1.4 4-3.1 1.6-6.15-1-9.9-10 1Zm-.3.1L10 4.7m2.3 5.4L14 4.7M6 12.1l6 .9 6-.9M12 10v6"/>`,
  woodlouse:`<path d="M2.9 16.5c-.6-5.6 2.9-10 8.7-10 4.4 0 7.7 2.9 8.2 7.5M2 16q9 2.9 17-1c2-1 3-3.9 3-6M6.5 16.6Q5 11 8 7.3m2 9.4q-1-6 2-10m1.7 9.7q-.5-5 2.25-8.4M6 17l-1 2m4-2v2m3-2v2m3-2.9.4 2.4m2.8-3.5 1.4 2.61"/>`,
  renew:`<path d="M20.2 9a8.6 8.6 0 1 0-.47 7M15 9h5.46V3.52"/>`,
  eye:`<path d="M1.5 12Q12-4.1 22.5 12 12 28.1 1.5 12Z"/><circle cx="12" cy="12" r="3.1"/>`
}
export const icon=(name:string,size=20)=>`<svg aria-hidden="true" focusable="false" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${strokes[name]}</svg>`

/** Etched fern frond with individually curved pinnae. */
export function insignia(){
  let paths=''
  const xy=(u:number)=>[4.2+32*u-5.7*Math.sin(2.951*u),54-51*u-2.51*Math.sin(3*u)]
  for(let i=0;i<13;i++)for(const side of [-1,1]){
    const f=.17+.062*i+(side>0?.021:0)
    const [x,y]=xy(f)
    const length=(4.53+11.1*Math.sin(f*3.65-.15))*(1-.39*f)*(side===1?1.26:1)
    const a=side===1?-17-9*f:-132+54*f
    const l=length*(1+.061*Math.cos(i*2.7))
    paths+=`<g transform="translate(${x} ${y}) rotate(${a}) scale(${l/12} ${side})"><path d="M0 0C3.2-1.86 6.4-.09 12.6-2.91 9.4.72 4.31 2.26 0 0Z" fill="currentColor"/><path d="M2 .06Q6 .36 10-1.26" fill="none" stroke="#382d16" stroke-width=".34"/></g>`
  }
  return `<svg class="frond" aria-hidden="true" viewBox="0 0 40 56" fill="currentColor"><path d="M3.6 55Q11.02 25.6 35.6 3L35 4Q13.42 25.5 5 55Z"/><path d="M30 8Q33 2 37.5 1Q36.4 4.3 30 8Z"/>${paths}</svg>`
}
