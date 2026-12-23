const services={
  gmail:['Gmail','Send one approved email','https://console.cloud.google.com/apis/library/gmail.googleapis.com'],
  sheets:['Google Sheets','Append one approved row','https://console.cloud.google.com/apis/library/sheets.googleapis.com'],
  slack:['Slack','Post one approved message','https://api.slack.com/apps']
};
function add(parent,tag,text,cls){
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text)e.textContent=text;
  parent.append(e);
  return e;
}
export function mountConnections(parent){
  const root=add(parent,'section','','panel oauth-panel');
  const bar=add(root,'div','','controls');
  add(bar,'h2','OAuth connections');
  const refresh=add(bar,'button','Refresh status');
  refresh.type='button';
  const note=add(root,'p','Reading local configuration…','muted');
  note.setAttribute('role','status');
  const consentLink=add(root,'a','','primary oauth-consent-link');
  consentLink.hidden=true;
  consentLink.rel='noreferrer';
  const grid=add(root,'div','','oauth-grid');
  const guide=add(root,'details');
  add(guide,'summary','First-time setup in VS Code');
  add(guide,'p','Open OAUTH.md in the project. Create your apps, edit the ignored .env locally, then restart RelayForge. Never paste tokens or client secrets into a workflow.');
  add(guide,'p','The Google Sheets permission covers spreadsheets accessible to your account. Use a dedicated test account. Desktop Slack posts as the authorizing user.');
  add(guide,'p','A stored grant can expire or be revoked. Refresh status reads local settings only. Connecting does not send messages or edit documents.');
  async function load(){
    refresh.disabled=true;
    try{
      const res=await fetch('/api/connections',{cache:'no-store'});
      if(!res.ok)throw Error('Connection status unavailable.');
      const result=await res.json();
      if(!root.isConnected)return;
      grid.replaceChildren();
      if(!result.pending){consentLink.hidden=true;consentLink.removeAttribute('href');}
      note.textContent=result.pending?'Complete '+services[result.pending][0]+' consent and refresh status.':
        result.localAuth?'Each external action requires a separate terminal review.':'Use the local coordinator terminal to manage accounts.';
      for(const s of result.services){
        const [name,description,href]=services[s.provider];
        const card=add(grid,'section','','oauth-card');
        add(card,'strong',name);
        add(card,'span',s.status+(s.reference?' · '+s.reference:''),s.linked?'ok':'muted');
        add(card,'p',description+(s.provider==='slack'?' as '+(s.mode==='user'?'you':'a bot'):'')+'.');
        add(card,'code',s.scope.split('/').at(-1));
        if(s.issue)add(card,'small',s.issue==='Set SLACK_CLIENT_ID and SLACK_CLIENT_SECRET'
          ? 'Run npm run oauth:setup for desktop Slack. Only bot mode needs a client secret.'
          : s.issue);
        if(s.linked){
          add(card,'small',s.expires?'Access expiry '+new Date(s.expires).toLocaleString():'No recorded expiry');
          const controls=add(card,'div','','controls');
          for(const action of ['test','disconnect','revoke']){
            const b=add(controls,'button',action==='test'?'Test connection':action==='disconnect'?'Disconnect':'Revoke');
            b.disabled=!result.localAuth||s.status==='mock'&&action!=='disconnect';
            b.onclick=async()=>{
              if(action!=='test'&&!confirm(action==='revoke'?'Revoke access at the provider? This may invalidate other Google grants for the same app.':'Remove only this local connection?'))return;
              b.disabled=true;note.textContent='Checking connection…';
              try{
                const res=await fetch('/api/connections/manage',{method:'POST',headers:{'Content-Type':'application/json'},
                  body:JSON.stringify({provider:s.provider,reference:s.reference,action,confirm:true})});
                const result=await res.json();
                if(!res.ok)throw Error(result.error);
                await load();note.textContent=result.message;
              }catch(e){note.textContent=e.message;b.disabled=false}
            };
          }
        }
        const link=add(card,'a',s.provider==='slack'?'Slack app settings':'Google API settings');
        link.href=href;link.target='_blank';link.rel='noreferrer noopener';
        const connect=add(card,'button',(s.linked?'Reconnect ':'Connect ')+name,'primary');
        connect.type='button';
        connect.disabled=!!(s.issue||result.pending||!result.localAuth);
        connect.onclick=async()=>{
          if(s.linked&&!confirm('Replace the existing '+name+' connection after consent?'))return;
          connect.disabled=true;
          consentLink.hidden=true;consentLink.removeAttribute('href');
          try{
            const response=await fetch('/api/connections/start',{method:'POST',
              headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:s.provider})});
            const data=await response.json();
            if(!response.ok)throw Error(data.error);
            const target=new URL(data.url);
            if(target.origin!==(s.provider==='slack'?'https://slack.com':'https://accounts.google.com'))throw Error('Unexpected provider');
            consentLink.href=target.href;
            consentLink.textContent='Open '+name+' authorization →';
            consentLink.hidden=false;
            await load();
            if(!consentLink.hidden)note.textContent='Open the authorization link above, complete consent, then return to RelayForge and refresh status.';
          }catch(e){connect.disabled=false;consentLink.hidden=true;note.textContent=e.message}
        };
      }
    }catch(e){note.textContent=e.message}
    finally{refresh.disabled=false}
  }
  refresh.onclick=load;
  load();
}
