let currentPage = 1;
let assignCtl=null;
document.addEventListener('DOMContentLoaded', () => {
  load(1);
  assignCtl=AssignCard.init({el:'assign-card',api,notify:(m,t)=>alertBox('alert-box',m,t),jerseyAllowed:()=>true,onDone:()=>load()});
});
async function load(page){
  if (page) currentPage = page;
  const d=await api('teams.php?action=list&' + pagerQuery(currentPage));
  document.getElementById('tbody').innerHTML=(d.teams||[]).map(t=>`<tr>
    <td>#${t.ranking}</td><td>${t.name}</td><td>${t.coach||'-'}</td><td>${t.player_count}</td><td>${t.wins}</td><td>${t.losses}</td>
    <td class="action-btns">
      <button class="btn btn-sm btn-primary" onclick='editT(${JSON.stringify(t)})'>Update</button>
      <button class="btn btn-sm btn-accent" onclick="perf(${t.id})">Performance</button>
      <button class="btn btn-sm btn-outline" onclick="showPlayers(${t.id})">View Players</button>
    </td></tr>`).join('')||'<tr><td colspan="7">No teams found.</td></tr>';
  renderTablePager('pager', d, 'load');
}
function editT(t){document.getElementById('e-id').value=t.id;document.getElementById('e-name').value=t.name;document.getElementById('e-coach').value=t.coach||'';document.getElementById('e-rank').value=t.ranking;openModal('editModal');}
document.getElementById('createForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);fd.append('action','create');const d=await api('teams.php',{method:'POST',body:fd});alertBox('alert-box',d.message,d.status==='success'?'success':'error');if(d.status==='success'){closeModal('createModal');e.target.reset();load(1);if(assignCtl)assignCtl.reloadTeams();}};
document.getElementById('editForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);fd.append('action','update');const d=await api('teams.php',{method:'POST',body:fd});alertBox('alert-box',d.message,d.status==='success'?'success':'error');if(d.status==='success'){closeModal('editModal');load();if(assignCtl)assignCtl.reloadTeams();}};
async function perf(id){const d=await api(`teams.php?action=performance&id=${id}`);if(d.status!=='success')return;const p=d.performance;
document.getElementById('perf-content').innerHTML=`<p><b>${p.name}</b> | Coach: ${p.coach||'-'}<br>Wins: ${p.wins} | Losses: ${p.losses} | Win Rate: ${p.win_rate}% | Rank: #${p.ranking}</p>
<table class="data-table"><thead><tr><th>Player</th><th>Position</th><th>Jersey</th><th>Status</th></tr></thead><tbody>${(p.players||[]).map(pl=>`<tr><td>${pl.first_name} ${pl.last_name}</td><td>${pl.position||'-'}</td><td>${pl.jersey_number||'-'}</td><td>${pl.status}</td></tr>`).join('')}</tbody></table>`;openModal('perfModal');}
async function showPlayers(id){
  const d=await api(`teams.php?action=players&id=${id}`);
  try{
    const fd=new FormData();
    fd.append('action','view_record');
    fd.append('type','team');
    fd.append('id',String(id));
    fd.append('name','Team #'+id);
    fetch(API+'audit_event.php',{method:'POST',body:fd,credentials:'same-origin'}).catch(()=>{});
  }catch(e){}
  alert((d.players||[]).map(p=>`${p.first_name} ${p.last_name} (#${p.jersey_number||'-'})`).join('\n')||'No players');
}
