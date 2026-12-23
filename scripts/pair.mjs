import {database} from '../src/database.mjs';
import {governance,username} from '../src/governance.mjs';
import {existsSync} from 'node:fs';
const [code,name]=process.argv.slice(2);
if(!/^[0-9a-f]{16}$/.test(code)||!username(name))throw Error('Use npm run pair -- REQUEST_ID MEMBER');
if(process.env.RELAY_PG_URL||process.env.RELAY_PG_HOST||!existsSync(process.env.RELAY_DB||'data/relayforge.sqlite'))throw Error('Select a local workspace');
const store=await database();
try{
  const {workspace}=await store.db.prepare('SELECT workspace FROM rf_space WHERE slot=1').get();
  if(process.env.RELAY_WORKSPACE && workspace!==process.env.RELAY_WORKSPACE)throw Error('Workspace mismatch');
  await governance(store,workspace).approve(code,name);
  console.log('Browser approved for eight hours. Return to the Command Centre.');
}finally{await store.db.close()}
