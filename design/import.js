// Figma Desktop run-once development plugin. Generated manifest from Figma required.
// Creates editable concept frames on the current page. No network, no changes to existing layers.
(async()=>{
 const palette={bg:'#0C0E15',side:'#10131C',card:'#151925',text:'#EEEEF4',muted:'#A0A5B7',accent:'#B3A3FF'};
 const fonts=await figma.listAvailableFontsAsync(), regular=fonts.find(x=>x.fontName.family==='Inter'&&x.fontName.style==='Regular')?.fontName,bold=fonts.find(x=>x.fontName.family==='Inter'&&['Bold','Semi Bold','SemiBold'].includes(x.fontName.style))?.fontName;
 if(!regular||!bold)throw Error('Inter fonts unavailable');
 await figma.loadFontAsync(regular);await figma.loadFontAsync(bold);
 const fill=hex=>[{type:'SOLID',color:{r:parseInt(hex.slice(1,3),16)/255,g:parseInt(hex.slice(3,5),16)/255,b:parseInt(hex.slice(5,7),16)/255}}];
 const frame=(parent,name,x,y,w,h,color,r=0)=>{const f=figma.createFrame();parent.appendChild(f);f.name=name;f.x=x;f.y=y;f.resize(w,h);f.fills=fill(color);f.cornerRadius=r;return f};
 const text=(p,v,size,x,y,heavy=false,c=palette.text)=>{const t=figma.createText();p.appendChild(t);t.fontName=heavy?bold:regular;t.characters=v;t.name=v;t.fontSize=size;t.fills=fill(c);t.x=x;t.y=y;return t};
 const start=figma.currentPage.children.reduce((m,n)=>Math.max(m,n.x+n.width),0)+100;
 function screen(title,x){const s=frame(figma.currentPage,title,x,0,1440,900,palette.bg);const sidebar=frame(s,'Sidebar',0,0,245,900,palette.side);text(sidebar,'RelayForge',28,24,28,true,palette.accent);text(sidebar,'WORKSPACE / STUDIO',12,24,72,false,palette.muted);
 ['Workflow studio','Execution history','Agent network','MCP registry','Benchmark lab','Improvement lab','Architecture'].forEach((v,i)=>text(sidebar,v,16,24,138+i*50,v===title,palette.muted));text(s,'RELAYFORGE / WORKSPACE',12,280,32,false,palette.muted);text(s,title,36,280,60,true);return s}
 const work=screen('Workflow studio',start);
 text(work,'Build, inspect and recover reliable agent workflows.',16,280,115,false,palette.muted);
 const banner=frame(work,'Workflow heading',280,155,1122,86,'#201B32',14);text(banner,'SCHOOL ADMISSIONS / WORKFLOW 01',11,18,14,false,palette.muted);text(banner,'Admissions recovery',23,18,35,true);text(banner,'Saved workflow  •  7 nodes',14,850,33,false,'#A2F5CF');
 const cv=frame(work,'Execution graph',280,255,846,500,palette.card,14);text(cv,'Execution graph',19,20,17,true);text(cv,'LINEAR / LOCAL SIMULATION',11,625,22,false,palette.muted);
 const surface=frame(cv,'Graph surface',12,60,822,370,palette.bg,10);
 const data=[['Manual trigger','Orchestrator','#A7F3D0','↯'],['Classify incident','Analyst','#B8A5FF','✳'],['Ground decision','Verifier','#79D9EF','◇'],['Agent handoff','Orchestrator','#F1ADFF','⇄'],['MCP tool call','Recovery agent','#8FBAFF','⌘'],['Operator policy','Policy gate','#FFD08A','✓'],['Record recovery','Recovery agent','#6DE3B6','◎']];
 const pos=data.map((_,i)=>({x:16+(Math.floor(i/3)%2?2-i%3:i%3)*270,y:12+Math.floor(i/3)*118}));
 for(let i=0;i<pos.length-1;i++){const a=pos[i],b=pos[i+1];if(a.y===b.y)frame(surface,'Relay connection',Math.min(a.x,b.x)+246,a.y+47,24,2,palette.accent);else frame(surface,'Relay connection',a.x+123,a.y+94,2,24,palette.accent)}
 const component=figma.createComponent();figma.currentPage.appendChild(component);component.name='Workflow node / base';component.x=start+3100;component.y=0;component.resize(246,94);component.fills=fill('#1C2030');component.cornerRadius=11;component.strokes=fill('#383C50');text(component,'↯',20,14,9,true,palette.accent);text(component,'01',10,210,12,false,palette.muted);text(component,'Manual trigger',16,14,36,true);text(component,'Orchestrator',12,14,65,false,palette.muted);
 data.forEach(([v,t,c,icon],i)=>{const n=component.createInstance();surface.appendChild(n);n.name=v;n.x=pos[i].x;n.y=pos[i].y;const labels=n.findAllWithCriteria({types:['TEXT']});labels[0].characters=icon;labels[0].fills=fill(c);labels[1].characters=String(i+1).padStart(2,'0');labels[2].characters=v;labels[3].characters=t});
 text(cv,'Connection pulse indicates execution order, not live traffic.',12,20,454,false,palette.muted);
 const inspector=frame(work,'Node inspector',1140,255,262,500,palette.card,14);text(inspector,'NODE INSPECTOR',11,18,18,false,palette.muted);text(inspector,'Manual trigger',22,18,66,true);text(inspector,'Starts a fictional run.',14,18,103,false,palette.muted);text(inspector,'Step 01 / Orchestrator',13,18,150);const run=frame(inspector,'Run saved workflow',18,414,226,45,palette.accent,8);text(run,'Run saved workflow',15,24,12,true,'#151425');
 ['Recorded runs','Succeeded','Recovered','Active policy'].forEach((v,i)=>{const m=frame(work,v,280+i*282,774,266,94,palette.card,12);text(m,v,12,14,13,false,palette.muted);text(m,i===3?'v1':'—',28,14,38,true)});
 const lab=screen('Benchmark lab',start+1520);text(lab,'Compare fixed, synthetic evaluation examples.',16,280,115,false,palette.muted);
 ['BASELINE 9 / 11','CANDIDATE 11 / 11','UNSUPPORTED CLAIMS 0','REVIEW REQUIRED'].forEach((v,i)=>{const q=frame(lab,'Metric '+i,280+i*282,160,264,120,palette.card,13);text(q,v,17,16,45,true,palette.accent)});
 const table=frame(lab,'Evaluation examples',280,310,1122,320,palette.card,13);text(table,'Evaluation results',20,20,20,true);[['Temporary timeout','Retry / pass'],['Invalid configuration','Stop / pass'],['Rate limit','Candidate improves'],['Unverified claim','Abstain / pass']].forEach((a,i)=>{text(table,a[0],16,20,85+48*i);text(table,a[1],16,800,85+48*i,false,palette.accent)});
 const r=frame(lab,'Improvement gate',280,650,1122,200,palette.card,13);text(r,'Controlled self-improvement',20,20,20,true);text(r,'Evaluate → compare → require human approval → promote.',16,20,65,false,palette.muted);
 figma.currentPage.selection=[work,lab];figma.viewport.scrollAndZoomIntoView([work,lab]);figma.closePlugin('RelayForge design frames created');
})();
