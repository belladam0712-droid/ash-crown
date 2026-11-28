import { initializeApp } from "https://gstatic.com";
import { getAuth, signInAnonymously } from "https://gstatic.com";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc,
  collection, query, where, orderBy, limit, onSnapshot, getDocs, arrayUnion, arrayRemove
} from "https://gstatic.com";

const firebaseConfig = {
  apiKey: "AIzaSyCdnhiIqV-QDn2qQFsFgvs6FsrnLDtaUPw",
  authDomain: "://firebaseapp.com",
  databaseURL: "https://firebaseio.com",
  projectId: "end-of-the-demise",
  storageBucket: "end-of-the-demise.firebasestorage.app",
  messagingSenderId: "981913851836",
  appId: "1:981913851836:web:619b8100ea934a6dd83db9",
  measurementId: "G-84K51W7SBK"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
let currentUserId = null, myData = null;

const LOCATIONS = {
  "잿빛 성문": { desc: "무너진 왕국의 입구. 모험가들이 모여 팀을 정비하는 안전지대입니다.", monster: "떠도는 망령", hp: 45, atk: 8, exp: 25 },
  "안개 낀 폐허": { desc: "짙은 안개 속에서 저주받은 병사들이 배회합니다.", monster: "녹슨 갑옷병", hp: 85, atk: 15, exp: 50 },
  "침묵의 숲": { desc: "빛이 들지 않는 고대 숲. 사나운 야수들이 숨어 있습니다.", monster: "그림자 늑대", hp: 130, atk: 22, exp: 85 },
  "왕의 지하묘지": { desc: "잿빛 왕관이 잠든 최심부. 강력한 수호자가 기다립니다.", monster: "타락한 근위대장", hp: 220, atk: 34, exp: 150 }
};

const logMsg = (msg) => {
  const box = document.getElementById("battleLog");
  box.innerHTML += `• ${msg}<br/>`;
  box.scrollTop = box.scrollHeight;
};

document.querySelectorAll(".tabBtn").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll(".tabBtn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tabContent").forEach(c => c.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.remove("hidden");
  };
});

document.getElementById("btnDirectLogin").onclick = async () => {
  const id = document.getElementById("loginId").value.trim().toLowerCase();
  const pw = document.getElementById("loginPw").value.trim();
  const statusEl = document.getElementById("loginStatus");
  if (id.length < 3 || pw.length < 4) { statusEl.textContent = "아이디 3자 이상, 비밀번호 4자 이상 입력하세요."; return; }
  statusEl.style.color = "#818cf8"; statusEl.textContent = "접속 중...";
  try {
    await signInAnonymously(auth);
    const accRef = doc(db, "accounts", id);
    const accSnap = await getDoc(accRef);
    if (accSnap.exists()) {
      if (accSnap.data().pw !== pw) { statusEl.style.color = "#f87171"; statusEl.textContent = "비밀번호가 일치하지 않습니다."; return; }
    } else { await setDoc(accRef, { id, pw }); }
    currentUserId = id;
    const userRef = doc(db, "users", id);
    const userSnap = await getDoc(userRef);
    document.getElementById("loginView").classList.add("hidden");
    if (!userSnap.exists()) { document.getElementById("createView").classList.remove("hidden"); } else { startGame(userRef); }
  } catch (e) { statusEl.style.color = "#f87171"; statusEl.textContent = "오류 발생: " + e.message; }
};

document.getElementById("btnLogout").onclick = () => location.reload();

document.getElementById("btnCreateChar").onclick = async () => {
  const nick = document.getElementById("inputNick").value.trim();
  const job = document.getElementById("selectJob").value;
  if (nick.length < 2) return alert("닉네임을 2자 이상 입력하세요.");
  const dup = await getDocs(query(collection(db, "users"), where("nick", "==", nick)));
  if (!dup.empty) return alert("이미 사용 중인 닉네임입니다.");
  const stats = job === "잿빛 기사" ? { hp: 130, atk: 18 } : job === "종말의 술사" ? { hp: 95, atk: 24 } : { hp: 110, atk: 21 };
  const userRef = doc(db, "users", currentUserId);
  await setDoc(userRef, { uid: currentUserId, nick, job, lv: 1, exp: 0, hp: stats.hp, maxHp: stats.hp, atk: stats.atk, location: "잿빛 성문", partyId: null, friends: [], rating: 1000 });
  document.getElementById("createView").classList.add("hidden");
  startGame(userRef);
};

function startGame(userRef) {
  document.getElementById("gameView").classList.remove("hidden");
  onSnapshot(userRef, (snap) => {
    if (!snap.exists()) return;
    myData = snap.data();
    document.getElementById("myNick").textContent = myData.nick;
    document.getElementById("myJob").textContent = myData.job;
    document.getElementById("myLv").textContent = myData.lv;
    document.getElementById("myHp").textContent = myData.hp;
    document.getElementById("myMaxHp").textContent = myData.maxHp;
    document.getElementById("myAtk").textContent = myData.atk;
    document.getElementById("myRating").textContent = myData.rating;
    document.getElementById("curLocation").textContent = myData.location;
    document.getElementById("locDesc").textContent = LOCATIONS[myData.location]?.desc || "";
    watchLocalPlayers(myData.location); renderFriends(myData.friends || []); watchParty(myData.partyId);
  });
  watchFriendRequests(); watchParties(); watchRankings();
}

document.querySelectorAll(".moveBtn").forEach(btn => {
  btn.onclick = async () => {
    const nextLoc = btn.dataset.loc;
    await updateDoc(doc(db, "users", currentUserId), { location: nextLoc });
    logMsg(`🗺️ <strong>${nextLoc}</strong>(으)로 이동했습니다.`);
    if (myData.partyId) {
      const pSnap = await getDoc(doc(db, "parties", myData.partyId));
      if (pSnap.exists() && pSnap.data().leaderUid === currentUserId) {
        for (const m of pSnap.data().members) { if (m !== currentUserId) await updateDoc(doc(db, "users", m), { location: nextLoc }); }
        logMsg(`🛡️ 팀장 권한으로 팀원 전원을 <strong>${nextLoc}</strong>(으)로 집결시켰습니다.`);
      }
    }
  };
});

let unsubLocal = null;
function watchLocalPlayers(loc) {
  if (unsubLocal) unsubLocal();
  unsubLocal = onSnapshot(query(collection(db, "users"), where("location", "==", loc)), (snap) => {
    const list = [];
    snap.forEach(d => { const u = d.data(); if (u.uid !== currentUserId) list.push(`${u.nick} (Lv.${u.lv} ${u.job})`); });
    document.getElementById("localPlayers").innerHTML = list.length ? list.join("<br/>") : "주변에 다른 모험가가 없습니다.";
  });
}

document.getElementById("btnHunt").onclick = async () => {
  if (myData.hp <= 0) return alert("체력이 부족합니다! 휴식을 취하세요.");
  const area = LOCATIONS[myData.location];
  const myPower = Math.floor(myData.atk * (myData.partyId ? 1.25 : 1.0));
  let mHp = area.hp, pHp = myData.hp;
  while (mHp > 0 && pHp > 0) { mHp -= myPower; if (mHp > 0) pHp -= area.atk; }
  if (pHp > 0) {
    let newExp = myData.exp + area.exp, newLv = myData.lv, newMaxHp = myData.maxHp, newAtk = myData.atk;
    if (newExp >= newLv * 100) { newExp -= newLv * 100; newLv++; newMaxHp += 20; newAtk += 4; pHp = newMaxHp; logMsg(`🎉 <strong>레벨 업! Lv.${newLv}</strong> 달성!`); }
    await updateDoc(doc(db, "users", currentUserId), { hp: pHp, exp: newExp, lv: newLv, maxHp: newMaxHp, atk: newAtk });
    logMsg(`⚔️ <strong>${area.monster}</strong> 처치! (+${area.exp} EXP)`);
  } else { await updateDoc(doc(db, "users", currentUserId), { hp: 1 }); logMsg(`💀 패배하여 후퇴했습니다.`); }
};

document.getElementById("btnRest").onclick = async () => { await updateDoc(doc(db, "users", currentUserId), { hp: myData.maxHp }); logMsg(`⛺ 체력을 모두 회복했습니다.`); };

document.getElementById("btnCreateParty").onclick = async () => {
  const name = document.getElementById("inputPartyName").value.trim();
  if (!name) return alert("팀 이름을 입력하세요.");
  const pRef = await addDoc(collection(db, "parties"), { name, leaderUid: currentUserId, leaderNick: myData.nick, members: [currentUserId] });
  await updateDoc(doc(db, "users", currentUserId), { partyId: pRef.id });
};

function watchParties() {
  onSnapshot(collection(db, "parties"), (snap) => {
    const box = document.getElementById("partyList"); box.innerHTML = "";
    snap.forEach(d => {
      const p = d.data(), div = document.createElement("div"); div.className = "list-item";
      div.innerHTML = `<span><strong>${p.name}</strong> (팀장: ${p.leaderNick} / ${p.members.length}명)</span>`;
      const btn = document.createElement("button"); btn.className = "sm"; btn.textContent = "참가";
      btn.onclick = async () => { await updateDoc(doc(db, "parties", d.id), { members: arrayUnion(currentUserId) }); await updateDoc(doc(db, "users", currentUserId), { partyId: d.id }); };
      div.appendChild(btn); box.appendChild(div);
    });
  });
}

let unsubParty = null;
function watchParty(partyId) {
  if (unsubParty) unsubParty();
  if (!partyId) { document.getElementById("noPartyBox").classList.remove("hidden"); document.getElementById("inPartyBox").classList.add("hidden"); return; }
  document.getElementById("noPartyBox").classList.add("hidden"); document.getElementById("inPartyBox").classList.remove("hidden");
  unsubParty = onSnapshot(doc(db, "parties", partyId), async (snap) => {
    if (!snap.exists()) return;
    const p = snap.data(); document.getElementById("myPartyName").textContent = p.name;
    const mList = [];
    for (const uid of p.members) { const uSnap = await getDoc(doc(db, "users", uid)); if (uSnap.exists()) { const u = uSnap.data(); mList.push(`• ${u.nick} (Lv.${u.lv} ${u.job}) ${uid === p.leaderUid ? "👑팀장" : ""}`); } }
    document.getElementById("partyMembers").innerHTML = mList.join("<br/>");
  });
}

document.getElementById("btnLeaveParty").onclick = async () => {
  const pid = myData.partyId, pRef = doc(db, "parties", pid), pSnap = await getDoc(pRef);
  if (pSnap.exists()) { const p = pSnap.data(); if (p.leaderUid === currentUserId && p.members.length <= 1) await deleteDoc(pRef); else await updateDoc(pRef, { members: arrayRemove(currentUserId) }); }
  await updateDoc(doc(db, "users", currentUserId), { partyId: null });
};

document.getElementById("btnAddFriend").onclick = async () => {
  const targetNick = document.getElementById("inputFriendNick").value.trim();
  if (!targetNick || targetNick === myData.nick) return alert("올바른 닉네임을 입력하세요.");
  const snap = await getDocs(query(collection(db, "users"), where("nick", "==", targetNick)));
  if (snap.empty) return alert("해당 닉네임의 모험가를 찾을 수 없습니다.");
  await addDoc(collection(db, "friendRequests"), { fromUid: currentUserId, fromNick: myData.nick, toUid: snap.docs[0].id });
  alert(`${targetNick}님에게 친구 요청을 보냈습니다!`); document.getElementById("inputFriendNick").value = "";
};

function watchFriendRequests() {
  onSnapshot(query(collection(db, "friendRequests"), where("toUid", "==", currentUserId)), (snap) => {
    const box = document.getElementById("friendRequests"); box.innerHTML = snap.empty ? "받은 요청이 없습니다." : "";
    snap.forEach(d => {
      const req = d.data(), div = document.createElement("div"); div.className = "list-item";
      div.innerHTML = `<span><strong>${req.fromNick}</strong>님의 친구 요청</span>`;
      const btn = document.createElement("button"); btn.className = "sm"; btn.textContent = "수락";
      btn.onclick = async () => { await updateDoc(doc(db, "users", currentUserId), { friends: arrayUnion(req.fromUid) }); await updateDoc(doc(db, "users", req.fromUid), { friends: arrayUnion(currentUserId) }); await deleteDoc(doc(db, "friendRequests", d.id)); };
      div.appendChild(btn); box.appendChild(div);
    });
  });
}

async function renderFriends(friendUids) {
  const box = document.getElementById("friendList");
  if (!friendUids.length) { box.textContent = "등록된 친구가 없습니다."; return; }
  const items = [];
  for (const uid of friendUids) { const s = await getDoc(doc(db, "users", uid)); if (s.exists()) { const f = s.data(); items.push(`<div class="list-item"><span><strong>${f.nick}</strong> (Lv.${f.lv} ${f.job})</span><span class="badge">${f.location}</span></div>`); } }
  box.innerHTML = items.join("");
}

function watchRankings() {
  onSnapshot(query(collection(db, "users"), orderBy("rating", "desc"), limit(20)), (snap) => {
    const box = document.getElementById("rankList"); box.innerHTML = ""; let rank = 1;
    snap.forEach(d => {
      const u = d.data(), div = document.createElement("div"); div.className = "list-item";
      div.innerHTML = `<span><strong>${rank}위. ${u.nick}</strong> (Lv.${u.lv} ${u.job}) - <span style="color:#fbbf24;">${u.rating}점</span></span>`;
      if (u.uid !== currentUserId) {
        const btn = document.createElement("button"); btn.className = "sm danger"; btn.textContent = "결투 신청";
        btn.onclick = async () => {
          const myScore = myData.atk * 5 + myData.maxHp + Math.floor(Math.random() * 40);
          const enemyScore = u.atk * 5 + u.maxHp + Math.floor(Math.random() * 40);
          if (myScore >= enemyScore) { await updateDoc(doc(db, "users", currentUserId), { rating: myData.rating + 20 }); await updateDoc(doc(db, "users", u.uid), { rating: Math.max(0, u.rating - 15) }); alert(`🏆 ${u.nick}님과의 랭킹전에서 승리했습니다! (+20점)`); }
          else { await updateDoc(doc(db, "users", currentUserId), { rating: Math.max(0, myData.rating - 15) }); await updateDoc(doc(db, "users", u.uid), { rating: u.rating + 20 }); alert(`💥 ${u.nick}님에게 패배했습니다... (-15점)`); }
        };
        div.appendChild(btn);
      }
      box.appendChild(div); rank++;
    });
  });
}
