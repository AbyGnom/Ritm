import {createHmac} from 'node:crypto';
export function companyIdentityTag(companyId:string,userId:string|null){
 return userId?createHmac('sha256',process.env.INVITE_SECRET!).update('ritm-chat-author-v1:'+companyId+':'+userId).digest('base64url'):null;
}
