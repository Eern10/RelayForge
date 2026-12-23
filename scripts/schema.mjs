import {initMail} from '../src/mail-store.mjs';
import {database} from '../src/database.mjs';
import {install} from '../src/governance.mjs';
import {settings} from '../src/release.mjs';
process.umask(0o077);
settings(process.env);
const store=await database();
try{await install(store);await store.tx(()=>initMail(store.db));console.log('Workspace schema 1 verified. No workflow revisions were changed.')}
finally{await store.db.close()}
