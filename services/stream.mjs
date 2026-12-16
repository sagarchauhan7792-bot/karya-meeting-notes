export class FixedLengthStream extends TransformStream {
 constructor(size){
  let n=0
  super({transform(chunk,c){n+=chunk.byteLength;if(n>size)throw Error('Overflow');c.enqueue(chunk)},flush(){if(n!==size)throw Error('Incomplete upload')}})
 }
}
