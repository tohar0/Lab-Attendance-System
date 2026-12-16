// Identity changes invalidate pending work even if the same user signs back in.
export function createAccountScope(){
  let current={id:undefined as string|undefined};
  return {
    change(id:string|undefined){
      if(id===current.id)return false;
      current={id};
      return true;
    },
    capture(){
      const origin=current;
      return ()=>origin===current;
    }
  };
}
