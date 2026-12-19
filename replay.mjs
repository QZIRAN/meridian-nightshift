import {observe} from './observe.mjs'
import {validateRow} from './validate.mjs'

const [instant,zone]=process.argv.slice(2)
if(!Intl.supportedValuesOf('timeZone').includes(zone))throw new Error('Expected a supported IANA zone')
validateRow({instant,zone,day:instant?.slice(0,10)})
const {input,truth}=observe(instant,zone)
console.log(input.facts)
console.log(truth==='NONE'?'Both dates agree.':'Observed drift: '+truth+' (UTC contract: '+input.expected+')')
