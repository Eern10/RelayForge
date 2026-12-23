// Disposable copy of the real Command Centre, with no .env, Keychain, OAuth or local database.
import {mkdtempSync,cpSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
const dir=mkdtempSync(join(tmpdir(),'relay-centre-'));
for(const path of ['src','public','package.json'])cpSync(path,join(dir,path),{recursive:true});
symlinkSync(resolve('node_modules'),join(dir,'node_modules'),'dir');
const server=spawn(process.execPath,['src/server.mjs'],{
  cwd:dir,stdio:'inherit',env:{PATH:process.env.PATH,HOME:dir,PORT:'0',RELAY_WORKERS:'2',
    RELAY_TEST_PROVIDER:'1',RELAY_TEST_PRIMARY_FAILURE:'1',RELAY_ISOLATED_TEST:'1'}
});
console.log('Temporary Command Centre · test provider · forced primary failures · no external tools');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.kill('SIGTERM'));
server.on('exit',code=>{rmSync(dir,{recursive:true,force:true});process.exitCode=code??1});
