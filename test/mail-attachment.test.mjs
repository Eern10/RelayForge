import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {importAttachment,listAttachments,loadAttachment,reviewedMailAction} from '../src/attachments.mjs';
import {payload} from '../src/providers.mjs';
test('image is sealed, pinned to exact review, and encoded as a MIME attachment',()=>{
  const temp=mkdtempSync(join(tmpdir(),'rf-attachment-test-'));
  const dir=join(temp,'vault'),env={RELAY_VAULT_KEY:'a1'.repeat(32)},path=join(temp,'synthetic.png');
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XblsAAAAASUVORK5CYII=','base64');
  try{
    writeFileSync(path,bytes);
    const ref=importAttachment(path,{dir,env});
    assert.deepEqual(listAttachments({dir}),[ref]);
    assert.deepEqual(loadAttachment(ref,{dir,env}),bytes);
    assert.notDeepEqual(readFileSync(join(dir,ref.sha256+'.sealed')),bytes);
    const node={type:'gmail',target:'review@example.test',subject:'Test',text:'Synthetic',requireAttachment:true,attachment:ref};
    const action=reviewedMailAction(node,{values:[]});
    assert.deepEqual(action.attachment,ref);
    assert.throws(()=>reviewedMailAction({...node,attachment:undefined},{values:[]}),/required photo/);
    assert.throws(()=>reviewedMailAction({...node,attachment:{...ref,name:'../unsafe'}},{values:[]}));
    const [url,body]=payload(action,a=>loadAttachment(a,{dir,env}));
    assert.equal(new URL(url).hostname,'gmail.googleapis.com');
    const mime=Buffer.from(body.raw,'base64url').toString();
    assert.match(mime,/multipart\/mixed/);assert.match(mime,/filename="photo.png"/);
    assert.ok(mime.includes(bytes.toString('base64').match(/.{1,76}/g).join('\r\n')));
    const sealed=join(dir,ref.sha256+'.sealed'),modified=readFileSync(sealed);modified[15]^=1;writeFileSync(sealed,modified);
    assert.throws(()=>loadAttachment(ref,{dir,env}));
  }finally{rmSync(temp,{recursive:true,force:true});}
});
