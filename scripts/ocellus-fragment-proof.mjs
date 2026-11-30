/** Verify the mature fragment from real draw samples before its legitimate
 * departure. A slow browser may reach departure before the test reads them. */
export function verifyFragmentContinuity(start,samples){
 if(!start?.loop||!Number.isFinite(start.elapsed)||typeof start.key!=="string"||!Number.isInteger(start.slot)||start.slot<0||!Array.isArray(samples))
  throw Error("Invalid mature fragment baseline");
 const mature=samples.filter(s=>s.cueKey===start.key);
 if(mature.length<2)throw Error("Missing mature fragment draw samples: "+JSON.stringify(samples));
 let elapsed=start.elapsed;
 for(const s of mature){
  if(!s.sameInstance||!s.sameSlot||!s.loop||s.key!==start.key||!Number.isFinite(s.elapsed)||s.elapsed+1e-8<elapsed)
   throw Error("Native fragment was recreated or rewound: "+JSON.stringify(s));
  elapsed=s.elapsed;
 }
 const end=mature[mature.length-1];
 if(elapsed-start.elapsed<.64)throw Error("Native fragment did not span a complete loop: "+JSON.stringify({start,end}));
 return {...end,elapsedIncrease:elapsed-start.elapsed,matureSamples:mature.length};
}
