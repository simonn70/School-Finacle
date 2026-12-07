(() => {
  'use strict';
  const icons = {
    dashboard:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    students:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 4v2"/>',
    people:'<circle cx="8" cy="8" r="3"/><circle cx="18" cy="9" r="2"/><path d="M2 21v-3a6 6 0 0 1 12 0v3M17 15a4 4 0 0 1 5 4v2"/>',
    book:'<path d="M12 5C9 3 5 3 2 4v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-3-1-7-1-10 1v15"/>',
    invoice:'<path d="M6 3h12a1 1 0 0 1 1 1v17l-3-2-4 2-4-2-3 2V4a1 1 0 0 1 1-1ZM9 8h6M9 12h6"/>',
    wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8V5a2 2 0 0 1 2-2h12M21 11h-5v5h5M17 13.5h.01"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    chart:'<path d="M4 3v17h17M8 15l4-5 4 3 5-7"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-1 3-3 1-3 3 2 2-1 3 3 3 3-1 2 3 3-1 1-3 3-1 2-3-2-2 1-3-3-3-3 1-2-2Z"/>',
    menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    moon:'<path d="M20.5 14a9 9 0 0 1-10.5-10.5A9 9 0 1 0 20.5 14Z"/>',
    download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>'
  };
  document.querySelectorAll('[data-icon]').forEach(el => {el.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[el.dataset.icon] || icons.dashboard}</svg>`;});
  const students = [
    {id:'ADM-024',name:'Ama Owusu',initials:'AO',className:'Basic 4',guardian:'Abena Owusu',billed:2000,paid:1200},
    {id:'ADM-061',name:'Kwame Asante',initials:'KA',className:'Basic 6',guardian:'Kwaku Asante',billed:2000,paid:850},
    {id:'ADM-018',name:'Akosua Boateng',initials:'AB',className:'Basic 2',guardian:'Efua Boateng',billed:2000,paid:2000},
    {id:'ADM-045',name:'Kofi Addo',initials:'KA',className:'Basic 5',guardian:'Akua Addo',billed:2000,paid:1500},
    {id:'ADM-032',name:'Esi Agyeman',initials:'EA',className:'Basic 3',guardian:'Yaw Agyeman',billed:2000,paid:2000}
  ];
  const money = value => value.toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2});
  const rows=document.getElementById('student-rows');
  const dialog=document.getElementById('detail-dialog');
  let filter='all';
  let query='';
  let visible=students;
  function renderRows(){
    visible=students.filter(s => (filter==='all'||(filter==='settled'?s.paid>=s.billed:s.paid<s.billed)) && `${s.name} ${s.id} ${s.className}`.toLowerCase().includes(query.toLowerCase()));
    rows.innerHTML=visible.map(s=>`<tr><td><div class="student"><span class="avatar">${s.initials}</span><div><strong>${s.name}</strong><small>${s.id}</small></div></div></td><td>${s.className}</td><td class="numeric">${money(s.billed)}</td><td class="numeric">${money(s.paid)}</td><td class="numeric">${money(s.billed-s.paid)}</td><td><span class="pill ${s.paid>=s.billed?'success':'warning'}">${s.paid>=s.billed?'Settled':'Part paid'}</span></td><td><button class="statement-button" data-student="${s.id}" aria-label="View ${s.name}'s statement">View statement</button></td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;padding:35px">No students match your search.</td></tr>';
    document.getElementById('row-count').textContent=`Showing ${visible.length} of ${students.length} sample students`;
    document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('active',b.dataset.filter===filter);b.setAttribute('aria-pressed',String(b.dataset.filter===filter));});
  }
  function openDialog(title,html){document.getElementById('dialog-title').textContent=title;document.getElementById('dialog-content').innerHTML=html;dialog.showModal();}
  document.getElementById('close-dialog').addEventListener('click',()=>dialog.close());
  rows.addEventListener('click',e=>{const button=e.target.closest('[data-student]');if(!button)return;const s=students.find(item=>item.id===button.dataset.student);openDialog(s.name,`<p class="dialog-note">${s.id} · ${s.className} · Term 1, 2026 / 2027<br>Guardian: ${s.guardian}</p><div class="statement-summary"><div><small>Net billed</small><strong>GH₵ ${money(s.billed)}</strong></div><div><small>Paid</small><strong>GH₵ ${money(s.paid)}</strong></div><div><small>Balance</small><strong>GH₵ ${money(s.billed-s.paid)}</strong></div></div><p class="dialog-note">Fictional student account. The full application will include dated charges, allocations, receipts and adjustments here.</p>`);});
  document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;renderRows();}));
  document.getElementById('table-search').addEventListener('input',e=>{query=e.target.value;renderRows();});
  document.getElementById('global-search').addEventListener('input',e=>{query=e.target.value;document.getElementById('table-search').value=query;renderRows();});
  document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!dialog.open){e.preventDefault();document.getElementById('global-search').focus();}});
  const showStudents=(outstanding=false)=>{filter=outstanding?'outstanding':'all';document.querySelector('.overview-content').hidden=true;document.getElementById('page-heading').textContent=outstanding?'Outstanding fees':'Students';document.getElementById('page-subtitle').textContent=outstanding?'See which student accounts still have a balance.':'Student records and fee settlement, together.';document.querySelectorAll('.nav-link').forEach(b=>{const active=b.dataset.page===(outstanding?'arrears':'students');b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});renderRows();};
  document.getElementById('all-students').addEventListener('click',()=>showStudents());
  document.querySelectorAll('[data-page]').forEach(button=>button.addEventListener('click',()=>{
    const page=button.dataset.page;
    if(page==='students'||page==='arrears')showStudents(page==='arrears');
    else if(page==='overview'){document.querySelector('.overview-content').hidden=false;document.getElementById('page-heading').textContent='Finance overview';document.getElementById('page-subtitle').textContent='Keep every payment accounted for, and every student in view.';document.querySelectorAll('.nav-link').forEach(b=>{b.classList.toggle('active',b===button);if(b===button)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});filter='all';renderRows();}
    else openDialog(button.textContent.trim(),'<p class="dialog-note">This section is part of the planned Next.js application. This local preview demonstrates the selected visual design; it does not connect to school records.</p>');
    document.getElementById('sidebar').classList.remove('mobile-open');if(innerWidth<=1000)document.getElementById('menu-toggle').setAttribute('aria-expanded','false');
  }));
  document.getElementById('record-payment').addEventListener('click',()=>openDialog('Record a payment','<p class="dialog-note">The full workflow will let a finance officer select a student, enter an amount, payment method and reference, then allocate the payment and issue a receipt.</p><p class="dialog-note" style="margin-top:15px">This is a design preview. No financial transaction will be recorded here.</p>'));
  document.getElementById('theme-toggle').addEventListener('click',()=>{const dark=document.body.classList.toggle('dark');document.getElementById('theme-toggle').setAttribute('aria-label',dark?'Switch to light theme':'Switch to dark theme');});
  document.getElementById('menu-toggle').setAttribute('aria-expanded',String(innerWidth>1000));
  document.getElementById('menu-toggle').addEventListener('click',()=>{const mobile=innerWidth<=1000;if(mobile)document.getElementById('sidebar').classList.toggle('mobile-open');else document.body.classList.toggle('sidebar-collapsed');document.getElementById('menu-toggle').setAttribute('aria-expanded',String(mobile?document.getElementById('sidebar').classList.contains('mobile-open'):!document.body.classList.contains('sidebar-collapsed')));});
  document.getElementById('export').addEventListener('click',()=>{const csv=['Student ID,Student,Class,Net billed GHS,Paid GHS,Balance GHS',...visible.map(s=>[s.id,s.name,s.className,s.billed,s.paid,s.billed-s.paid].join(','))].join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download='schoolledger-sample-balances.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  const series={term:[18000,25000,22000,34000,29000,44800],november:[34000,29000,44800]};
  function updateChart(period){const values=series[period];const points=values.map((v,i)=>[70+i*(570/(values.length-1)),180-v/50000*160]);const line=points.map((p,i)=>`${i?'L':'M'}${p[0]} ${p[1]}`).join(' ');document.getElementById('chart-line').setAttribute('d',line);document.getElementById('chart-area').setAttribute('d',`${line} L640 180 L70 180Z`);document.getElementById('chart-dots').innerHTML=points.map((p,i)=>`<circle class="data-point" cx="${p[0]}" cy="${p[1]}" r="4"><title>Week ${i+(period==='term'?1:4)}: GH₵ ${money(values[i])}</title></circle>`).join('');const total=values.reduce((a,b)=>a+b,0);document.getElementById('balance-amount').innerHTML=`GH₵ ${total.toLocaleString('en-GH')}<span>.00</span>`;document.getElementById('chart-total').innerHTML=`${total.toLocaleString('en-GH')}<span>.00</span>`;const labels=document.querySelectorAll('.chart-labels text');labels.forEach((el,i)=>{if(i>=5)el.remove();});const group=document.querySelector('.chart-labels');points.forEach((p,i)=>{const text=document.createElementNS('http://www.w3.org/2000/svg','text');text.setAttribute('x',String(p[0]-18));text.setAttribute('y','211');text.textContent=`Week ${i+(period==='term'?1:4)}`;group.appendChild(text);});document.getElementById('chart-desc').textContent=`${period==='term'?'Full term':'November'} weekly collections in Ghana cedis: ${values.join(', ')}. Total ${total}.`;document.getElementById('chart-period-label').textContent=period==='term'?'Term 1 · 6 weeks':'November · 3 weeks';}
  document.getElementById('period').addEventListener('change',e=>updateChart(e.target.value));
  renderRows();updateChart('term');
})();
