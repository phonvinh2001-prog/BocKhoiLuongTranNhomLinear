// Straight lines of a PDF exported from CAD, in pixels of the page image. Scanned PDFs give none.
const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
export function pdfSegments(list,OPS,viewport,limit=60000){
  const out=[];let m=[...viewport],color='0,0,0',dash='',path=[];const stack=[],at=(x,y)=>({x:m[0]*x+m[2]*y+m[4],y:m[1]*x+m[3]*y+m[5]});
  const flush=(stroke,fill)=>{if(stroke||fill)for(const s of path)if(out.length<limit&&Math.hypot(s.a.x-s.b.x,s.a.y-s.b.y)>.4)out.push({...s,layer:(stroke?'nét ':'tô ')+color+dash});path=[];};
  const named=new Map(Object.entries(OPS).map(([k,v])=>[v,k]));
  for(let i=0;i<list.fnArray.length;i++){const op=named.get(list.fnArray[i]),a=list.argsArray[i];
    if(op==='save')stack.push([m,color,dash]);else if(op==='restore'){if(stack.length)[m,color,dash]=stack.pop();}
    else if(op==='transform')m=mul(m,a);
    else if(op==='paintFormXObjectBegin'){stack.push([m,color,dash]);if(a?.[0])m=mul(m,a[0]);}else if(op==='paintFormXObjectEnd'){if(stack.length)[m,color,dash]=stack.pop();}
    else if(op==='setStrokeRGBColor')color=Array.from(typeof a[0]==='string'?[a[0]]:a).join();
    else if(op==='setDash')dash=a?.[0]?.length?' đứt':'';
    else if(op==='constructPath'){const [ops,xy]=a;let k=0,p=null,first=null;const go=(x,y)=>{const q=at(x,y);if(p)path.push({a:p,b:q});p=q;};
      for(const o of ops){const n=named.get(o);if(n==='moveTo'){p=first=at(xy[k],xy[k+1]);k+=2;}else if(n==='lineTo'){go(xy[k],xy[k+1]);k+=2;}
        else if(n==='curveTo'||n==='curveTo2'||n==='curveTo3'){const c=n==='curveTo'?6:4;const q=at(xy[k+c-2],xy[k+c-1]);if(p)path.push({a:p,b:q,curve:true});p=q;k+=c;}
        else if(n==='closePath'){if(p&&first)path.push({a:p,b:first});p=first;}
        else if(n==='rectangle'){const [x,y,w,h]=[xy[k],xy[k+1],xy[k+2],xy[k+3]];k+=4;const r=[at(x,y),at(x+w,y),at(x+w,y+h),at(x,y+h)];r.forEach((q,j)=>path.push({a:q,b:r[(j+1)%4]}));p=first=r[0];}}}
    else if(['stroke','closeStroke','fillStroke','eoFillStroke','closeFillStroke','closeEOFillStroke'].includes(op))flush(true);else if(op==='fill'||op==='eoFill')flush(false,true);else if(op==='endPath')flush(false);
  }
  return out;
}
