import {release} from '../../v3/release';

export const dynamic='force-static';
export function GET(){
  return Response.json(release);
}
