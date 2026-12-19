export function finished(mode,completed,elapsedMs){
  if(mode==='--trial')return completed>=8
  if(mode==='--night')return completed>0 && elapsedMs >= (6*60+5)*60*1000
  throw new Error('Expected --night or --trial')
}
