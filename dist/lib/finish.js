// Base-to-end-A axis in robot coordinates. Forward points toward the outlet.
// Upright ignores azimuth; inverted objects must never count as upright.
export function classifyFinish({forward,side,up},angleTarget=5,uprightTilt=15,sidePitchMax=45){
 const length=Math.hypot(forward,side,up);
 if(!Number.isFinite(length)||length<1e-12)return {state:'other',good:false,axisError:null};
 const vertical=Math.max(-1,Math.min(1,up/length));
 const tilt=Math.acos(vertical)*180/Math.PI;
 if(tilt<=uprightTilt+1e-9)return {state:'upright',good:true,axisError:null};
 const pitch=Math.asin(Math.abs(vertical))*180/Math.PI;
 const error=Math.atan2(Math.abs(side),Math.abs(forward))*180/Math.PI;
 if(pitch<=sidePitchMax+1e-9&&error<=angleTarget+1e-9)return {state:forward>=0?'end-a-first':'end-b-first',good:true,axisError:error};
 return {state:'other',good:false,axisError:error};
}
