// Generate the two D1 console scripts from the same definitions used in the Worker.
import {writeFileSync} from 'node:fs';
import {phoneKey,mailKey} from '../desk-identity.mjs';
import {tables} from '../accounts.mjs';
const write=(file,lines)=>writeFileSync(new URL(file,import.meta.url),lines.join(';\n')+';\n');
write('desk-v5-check.sql',[mailKey,phoneKey].map((key,i)=>`SELECT '${i?'mobile':'email'}' AS conflict,group_concat(id) AS client_ids FROM accounts WHERE ${key}<>'' GROUP BY ${key} HAVING count(*)>1`));
write('desk-v5.sql',tables);
