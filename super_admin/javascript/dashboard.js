document.addEventListener('DOMContentLoaded',async()=>{
  const d=await api('dashboard.php');
  if(d.status!=='success')return;
  const s=d.stats;
  document.getElementById('total-players').textContent=s.total_players;
  document.getElementById('active-players').textContent=s.active_players;
  document.getElementById('injured-players').textContent=s.injured_players;
  document.getElementById('team-ranking').textContent=s.team_ranking!=='-'?'#'+s.team_ranking:'-';
  document.getElementById('win-rate').textContent=s.win_rate+'%';
  document.getElementById('overall-record').textContent=s.total_wins+'W - '+s.total_losses+'L';
  setQaBadge('pending-reg', s.pending_registrations);
  setQaBadge('pending-del', s.pending_deletions);
});

function setQaBadge(id, n){
  const el=document.getElementById(id);
  if(!el)return;
  const count=Number(n)||0;
  el.textContent=String(count);
  el.hidden=count<=0;
  el.style.display=count>0?'':'none';
}
