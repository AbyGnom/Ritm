import { Prisma } from '@prisma/client';
export async function publishNotices(tx:Prisma.TransactionClient, recipients:(string|null|undefined)[], kind:string, payload:Prisma.InputJsonObject, except?:string){
 const ids=[...new Set(recipients.filter((id):id is string=>!!id&&id!==except))];
 if(ids.length)await tx.notification.createMany({data:ids.map(recipientId=>({recipientId,kind,payload}))});
}
