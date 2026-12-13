// Metsa Müşteri Defteri — uygulama kodu.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, updateProfile, signOut, reload, connectAuthEmulator,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache,
  collection, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, connectFirestoreEmulator,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const SURUM = "1.0";

// ---------------------------------------------------------------- Sabitler
const OPT = {
  tip: [["konut", "Konut"], ["ticari", "Ticari"], ["arsa", "Arsa"], ["diger", "Diğer"]],
  durum: [["sicak", "Sıcak"], ["ilik", "Ilık"], ["soguk", "Soğuk"]],
  kaynak: [["tanidik", "Tanıdık"], ["referans", "Referans"], ["ilan", "İlan"], ["sosyal", "Sosyal medya"], ["bolge", "Bölge çalışması"], ["diger", "Diğer"]],
  yetki: [["yetkili", "Yetkili portföy"], ["gorusuluyor", "Görüşülüyor"], ["yetkisiz", "Yetkisiz"]],
};
const KINDS = {
  alici: {
    coll: "alicilar", tekil: "alıcı", baslik: "Yeni alıcı",
    islem: [["satilik", "Satılık arıyor"], ["kiralik", "Kiralık arıyor"]],
    fiyat: "butce", fiyatEtiket: "Bütçe (₺)", bolgeEtiket: "Aradığı bölge",
    hint: "Ev, işyeri veya arsa arayan kişiler. Kiralıkta bütçe aylık kira olarak yazılır.",
  },
  satici: {
    coll: "saticilar", tekil: "satıcı", baslik: "Yeni satıcı / mülk sahibi",
    islem: [["satilik", "Satılık"], ["kiralik", "Kiralık"]],
    fiyat: "fiyat", fiyatEtiket: "İstenen fiyat (₺)", bolgeEtiket: "Mülkün bölgesi",
    hint: "Mülkünü satmak veya kiraya vermek isteyen kişiler. Kiralıkta fiyat aylık kira olarak yazılır.",
  },
};
function fields(kind) {
  const k = KINDS[kind];
  const f = [
    { n: "ad", l: "Ad soyad", t: "text", req: 1 },
    { n: "telefon", l: "Telefon", t: "tel", req: 1, ph: "05xx xxx xx xx" },
    { n: "islem", l: "İşlem", t: "seg", o: k.islem, req: 1, wide: 1 },
    { n: "tip", l: "Mülk tipi", t: "select", o: OPT.tip },
    { n: "bolge", l: k.bolgeEtiket, t: "text", list: "bolge-listesi" },
  ];
  if (kind === "satici") f.push({ n: "adres", l: "Adres / site", t: "text", wide: 1 });
  f.push({ n: k.fiyat, l: k.fiyatEtiket, t: "number" }, { n: "oda", l: "Oda / özellik", t: "text", ph: "3+1, bahçeli" });
  if (kind === "satici") f.push({ n: "yetki", l: "Yetki durumu", t: "select", o: OPT.yetki });
  f.push(
    { n: "durum", l: "Durum", t: "select", o: OPT.durum },
    { n: "kaynak", l: "Nereden geldi", t: "select", o: OPT.kaynak },
    { n: "sonTemas", l: "Son temas", t: "date" },
    { n: "not", l: "Not", t: "textarea", wide: 1 },
  );
  return f;
}

// ---------------------------------------------------------------- Yardımcılar
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = new Intl.NumberFormat("tr-TR");
const label = (opts, v) => (opts.find((o) => o[0] === v) || [, ""])[1];
const norm = (s) => String(s || "").toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const lowerEmail = (s) => String(s || "").trim().toLowerCase();
function localToday() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function daysSince(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(y, m - 1, d); const n = new Date(); n.setHours(0, 0, 0, 0);
  return Math.round((n - t) / 864e5);
}
function waNumber(tel) {
  let d = String(tel || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = "90" + d.slice(1);
  else if (d.length === 10 && d.startsWith("5")) d = "90" + d;
  return d.length >= 11 ? d : "";
}
function hataMetni(e) {
  const c = (e && e.code) || "";
  const m = {
    "auth/invalid-email": "E-posta adresi geçerli değil.",
    "auth/missing-password": "Şifrenizi yazın.",
    "auth/invalid-credential": "E-posta veya şifre hatalı.",
    "auth/wrong-password": "E-posta veya şifre hatalı.",
    "auth/user-not-found": "Bu e-postayla bir hesap yok. Önce hesap oluşturun.",
    "auth/email-already-in-use": "Bu e-postayla zaten bir hesap var. Giriş yapın veya şifrenizi yenileyin.",
    "auth/weak-password": "Şifre en az 6 karakter olmalı.",
    "auth/too-many-requests": "Çok fazla deneme yapıldı. Birkaç dakika bekleyip tekrar deneyin.",
    "auth/network-request-failed": "İnternet bağlantısı yok. Bağlantınızı kontrol edin.",
    "permission-denied": "Bu işlem için yetkiniz yok. Broker'ınızla görüşün.",
    "unavailable": "Sunucuya ulaşılamıyor. İnternet gelince kayıt otomatik gönderilir.",
  };
  return m[c] || "Bir sorun oluştu. Tekrar deneyin.";
}
const yapilandirildi = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);

// ---------------------------------------------------------------- Durum
const S = {
  user: null, uid: null, email: "", ad: "", isBroker: false,
  data: {}, subs: {}, kayitlar: {}, bolgeler: {}, danismanlar: [],
  view: "alici", edit: { alici: null, satici: null }, confirmDel: null,
  filtre: { alici: { q: "", islem: "", durum: "", sira: "yeni" }, satici: { q: "", islem: "", durum: "", sira: "yeni" } },
  ofisUid: "", loaded: false, unsubs: [],
};
let app, auth, db;

function nameOf(uid) {
  if (uid === S.uid) return S.ad || "Siz";
  return (S.kayitlar[uid] && S.kayitlar[uid].ad) || (S.bolgeler[uid] && S.bolgeler[uid].ad) || "Danışman";
}

// ---------------------------------------------------------------- Ekranlar
function goster(ekran) {
  $("#yukleniyor").hidden = true;
  $("#auth").hidden = ekran === "app";
  $("#app").hidden = ekran !== "app";
  for (const id of ["f-giris", "f-kayit", "f-sifre", "d-dogrula", "d-bekle", "d-ayar"]) $("#" + id).hidden = id !== ekran;
}
function mesaj(id, text, cls) { const m = $("#" + id); m.textContent = text || ""; m.className = "msg" + (cls ? " " + cls : ""); }

function authBagla() {
  $$("[data-go]").forEach((b) => b.addEventListener("click", () => {
    const hedef = { giris: "f-giris", kayit: "f-kayit", sifre: "f-sifre" }[b.dataset.go];
    const email = $("#g-email").value || $("#k-email").value || $("#s-email").value;
    for (const id of ["g-email", "k-email", "s-email"]) if (!$("#" + id).value) $("#" + id).value = email;
    goster(hedef);
  }));
  $$("[data-cikis]").forEach((b) => b.addEventListener("click", () => signOut(auth)));

  $("#f-giris").addEventListener("submit", async (e) => {
    e.preventDefault(); mesaj("g-msg", "Giriş yapılıyor…");
    try { await signInWithEmailAndPassword(auth, lowerEmail($("#g-email").value), $("#g-sifre").value); mesaj("g-msg", ""); }
    catch (err) { mesaj("g-msg", hataMetni(err), "err"); }
  });
  $("#f-kayit").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ad = $("#k-ad").value.trim();
    if (!ad) { mesaj("k-msg", "Adınızı ve soyadınızı yazın.", "err"); return; }
    mesaj("k-msg", "Hesap oluşturuluyor…");
    try {
      const cred = await createUserWithEmailAndPassword(auth, lowerEmail($("#k-email").value), $("#k-sifre").value);
      await updateProfile(cred.user, { displayName: ad });
      await sendEmailVerification(cred.user);
      mesaj("k-msg", "");
      ekranSec(cred.user);
    } catch (err) { mesaj("k-msg", hataMetni(err), "err"); }
  });
  $("#f-sifre").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await sendPasswordResetEmail(auth, lowerEmail($("#s-email").value)); mesaj("s-msg", "Bağlantı gönderildi. E-postanızı kontrol edin.", "ok"); }
    catch (err) { mesaj("s-msg", hataMetni(err), "err"); }
  });
  $("#d-kontrol").addEventListener("click", async () => {
    mesaj("d-msg", "Kontrol ediliyor…");
    try {
      await reload(auth.currentUser);
      if (!auth.currentUser.emailVerified) { mesaj("d-msg", "Henüz doğrulanmamış. E-postadaki bağlantıya tıklayın.", "err"); return; }
      await auth.currentUser.getIdToken(true);
      mesaj("d-msg", "");
      ekranSec(auth.currentUser);
    } catch (err) { mesaj("d-msg", hataMetni(err), "err"); }
  });
  $("#d-tekrar").addEventListener("click", async () => {
    try { await sendEmailVerification(auth.currentUser); mesaj("d-msg", "Bağlantı tekrar gönderildi.", "ok"); }
    catch (err) { mesaj("d-msg", hataMetni(err), "err"); }
  });
  $("#b-kontrol").addEventListener("click", () => { mesaj("b-msg", "Kontrol ediliyor…"); ekranSec(auth.currentUser); });
}

async function ekranSec(user) {
  if (!user) { uygulamayiKapat(); goster("f-giris"); return; }
  if (!user.emailVerified) { $("#d-email").textContent = user.email; goster("d-dogrula"); return; }
  const email = lowerEmail(user.email);
  try {
    const yon = await getDoc(doc(db, "yoneticiler", email));
    let izin = yon.exists();
    let danisman = null;
    if (!izin) {
      danisman = await getDoc(doc(db, "danismanlar", email));
      izin = danisman.exists() && danisman.data().aktif === true;
    }
    if (!izin) {
      $("#b-email").textContent = email;
      mesaj("b-msg", danisman && danisman.exists() ? "Erişiminiz broker tarafından kapatılmış." : "");
      goster("d-bekle"); return;
    }
    S.user = user; S.uid = user.uid; S.email = email; S.isBroker = yon.exists();
    S.ad = user.displayName || (danisman && danisman.exists() && danisman.data().ad) || email;
    uygulamayiAc();
  } catch (err) {
    $("#b-email").textContent = email;
    mesaj("b-msg", hataMetni(err), "err");
    goster("d-bekle");
  }
}

// ---------------------------------------------------------------- Form
function buildForm(kind) {
  const k = KINDS[kind];
  const html = fields(kind).map((f) => {
    const id = `${kind}-${f.n}`;
    const req = f.req ? ' <span class="req">*</span>' : "";
    const cls = f.wide || f.t === "textarea" ? "f wide" : "f";
    if (f.t === "seg") {
      return `<div class="${cls}"><span>${f.l}${req}</span><div class="seg" role="radiogroup" aria-label="${f.l}">` +
        f.o.map((o, i) => `<label><input type="radio" name="${id}" id="${id}-${o[0]}" value="${o[0]}"${i === 0 ? " checked" : ""}><span>${o[1]}</span></label>`).join("") + `</div></div>`;
    }
    let input;
    if (f.t === "select") input = `<select id="${id}" name="${id}"><option value="">Seçin</option>${f.o.map((o) => `<option value="${o[0]}">${o[1]}</option>`).join("")}</select>`;
    else if (f.t === "textarea") input = `<textarea id="${id}" name="${id}" maxlength="1000"></textarea>`;
    else input = `<input id="${id}" name="${id}" type="${f.t}"${f.t === "number" ? ' min="0" step="1000" inputmode="numeric"' : ""}${f.t === "tel" ? ' inputmode="tel" autocomplete="off"' : ""}${f.ph ? ` placeholder="${f.ph}"` : ""}${f.list ? ` list="${f.list}"` : ""}${f.req ? " required" : ""} maxlength="120">`;
    return `<label class="${cls}" for="${id}"><span>${f.l}${req}</span>${input}</label>`;
  }).join("");
  $(`#form-${kind}-wrap`).innerHTML =
    `<h2 id="form-${kind}-title">${k.baslik}</h2><p class="hint">${k.hint}</p>
     <form id="form-${kind}" novalidate><div class="grid">${html}</div>
     <div class="actions"><button class="primary" type="submit" id="save-${kind}">Kaydet</button>
     <button type="button" id="cancel-${kind}" hidden>Vazgeç</button><span class="msg" id="msg-${kind}" role="status"></span></div></form>`;
  $(`#${kind}-sonTemas`).value = localToday();
  $(`#form-${kind}`).addEventListener("submit", (e) => { e.preventDefault(); save(kind); });
  $(`#cancel-${kind}`).addEventListener("click", () => resetForm(kind));
}
function readForm(kind) {
  const form = $(`#form-${kind}`); const obj = {};
  for (const f of fields(kind)) {
    let v = form.elements[`${kind}-${f.n}`].value;
    v = typeof v === "string" ? v.trim() : v;
    if (f.t === "number") v = v === "" ? null : Math.max(0, Number(v)) || null;
    obj[f.n] = v;
  }
  return obj;
}
function fillForm(kind, rec) {
  const form = $(`#form-${kind}`);
  for (const f of fields(kind)) {
    const v = rec[f.n];
    if (f.t === "seg") { const r = form.querySelector(`#${kind}-${f.n}-${v}`); if (r) r.checked = true; }
    else form.elements[`${kind}-${f.n}`].value = v == null ? "" : v;
  }
}
function resetForm(kind) {
  S.edit[kind] = null;
  $(`#form-${kind}`).reset();
  $(`#${kind}-sonTemas`).value = localToday();
  $(`#form-${kind}-title`).textContent = KINDS[kind].baslik;
  $(`#save-${kind}`).textContent = "Kaydet";
  $(`#cancel-${kind}`).hidden = true;
  renderList(kind);
}
const setMsg = (kind, text, cls) => mesaj(`msg-${kind}`, text, cls);

let ozetYazildi = false;
async function ozetiGuncelle() {
  if (ozetYazildi) return;
  const mevcut = S.kayitlar[S.uid];
  if (mevcut && mevcut.ad === S.ad && mevcut.email === S.email) { ozetYazildi = true; return; }
  await setDoc(doc(db, "kayitlar", S.uid), { ad: S.ad, email: S.email, guncelleme: new Date().toISOString() });
  ozetYazildi = true;
}

async function save(kind) {
  const obj = readForm(kind);
  if (!obj.ad) { setMsg(kind, "Ad soyad yazın.", "err"); $(`#${kind}-ad`).focus(); return; }
  if (String(obj.telefon).replace(/\D/g, "").length < 10) { setMsg(kind, "Telefonu en az 10 haneli yazın.", "err"); $(`#${kind}-telefon`).focus(); return; }
  const btn = $(`#save-${kind}`); btn.disabled = true; setMsg(kind, "Kaydediliyor…");
  const now = new Date().toISOString(); obj.guncelleme = now;
  const col = collection(db, "kayitlar", S.uid, KINDS[kind].coll);
  const wasEdit = !!S.edit[kind];
  try {
    // Çevrimdışıyken yazma sunucuya ulaşana kadar beklemesin diye sonucu beklemeden formu temizle.
    const islem = wasEdit ? updateDoc(doc(col, S.edit[kind]), obj) : addDoc(col, { ...obj, olusturma: now });
    ozetiGuncelle().catch(() => {});
    resetForm(kind);
    btn.disabled = false;
    setMsg(kind, wasEdit ? "Güncellendi." : `${obj.ad} kaydedildi.`, "ok");
    await islem;
  } catch (err) { btn.disabled = false; setMsg(kind, hataMetni(err), "err"); }
}

// ---------------------------------------------------------------- Eşleşme
function matches(a, s) {
  if (!a.islem || a.islem !== s.islem) return false;
  if (a.tip && s.tip && a.tip !== s.tip) return false;
  const ab = norm(a.bolge), sb = norm(s.bolge);
  if (!ab || !sb || !(ab.includes(sb) || sb.includes(ab))) return false;
  if (a.butce && s.fiyat && s.fiyat > a.butce * 1.1) return false;
  return true;
}
const allRecs = (coll) => Object.values(S.data).flatMap((d) => d[coll] || []);

// ---------------------------------------------------------------- Kartlar
function card(kind, r, opts = {}) {
  const k = KINDS[kind];
  const d = daysSince(r.sonTemas);
  const temas = d == null ? "Temas tarihi yok" : d <= 0 ? "Bugün görüşüldü" : d === 1 ? "Dün görüşüldü" : `Son temas ${d} gün önce`;
  const wa = waNumber(r.telefon);
  const telHref = String(r.telefon || "").replace(/[^\d+]/g, "");
  const chips = [
    `<span class="chip strong">${esc(label(k.islem, r.islem))}</span>`,
    r.tip ? `<span class="chip">${esc(label(OPT.tip, r.tip))}</span>` : "",
    r.bolge ? `<span class="chip" title="${esc(r.bolge)}">${esc(r.bolge)}</span>` : "",
    r.adres ? `<span class="chip" title="${esc(r.adres)}">${esc(r.adres)}</span>` : "",
    r.oda ? `<span class="chip">${esc(r.oda)}</span>` : "",
    r[k.fiyat] ? `<span class="chip money">${money.format(r[k.fiyat])} ₺${r.islem === "kiralik" ? "/ay" : ""}</span>` : "",
    r.kaynak ? `<span class="chip">${esc(label(OPT.kaynak, r.kaynak))}</span>` : "",
  ].join("");
  const yetki = kind === "satici" && r.yetki ? `<span class="${r.yetki === "yetkili" ? "yetki-yetkili" : "yetki"}">${esc(label(OPT.yetki, r.yetki))}</span>` : "";
  const pool = opts.matchPool || [];
  const m = kind === "alici" ? pool.filter((s) => matches(r, s)) : pool.filter((a) => matches(a, r));
  const other = kind === "alici" ? KINDS.satici : KINDS.alici;
  const matchHtml = m.length
    ? `<details class="match"><summary>${m.length} uygun ${kind === "alici" ? "satıcı" : "alıcı"}</summary><ul>${m.slice(0, 10).map((x) =>
        `<li>${esc(x.ad)} · ${esc(x.bolge || "")}${x[other.fiyat] ? " · " + money.format(x[other.fiyat]) + " ₺" : ""}${opts.showOwner && x.uid !== r.uid ? " · " + esc(nameOf(x.uid)) : ""}</li>`).join("")}</ul></details>`
    : "";
  const btns = opts.readOnly ? "" : S.confirmDel === r.id
    ? `<span class="msg">Silinsin mi?</span><button class="small danger" data-act="del-yes" data-id="${r.id}">Evet, sil</button><button class="small" data-act="del-no">Vazgeç</button>`
    : `<button class="small" data-act="touch" data-id="${r.id}" title="Son temas tarihini bugün yap">Bugün görüştüm</button><button class="small" data-act="edit" data-id="${r.id}">Düzenle</button><button class="small danger" data-act="del" data-id="${r.id}">Sil</button>`;
  return `<article class="kayit${S.edit[kind] === r.id && !opts.readOnly ? " editing" : ""}">
    <div class="k-head"><h3>${esc(r.ad)}</h3>${r.durum ? `<span class="pill ${esc(r.durum)}">${esc(label(OPT.durum, r.durum))}</span>` : ""}</div>
    <div class="tel"><span class="num">${esc(r.telefon)}</span>${telHref ? `<a href="tel:${esc(telHref)}">Ara</a>` : ""}${wa ? `<a class="wa" href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ""}${yetki}</div>
    <div class="chips">${chips}</div>
    ${r.not ? `<p class="k-note">${esc(r.not)}</p>` : ""}
    ${matchHtml}
    <div class="k-foot"><span class="temas${d != null && d >= 30 ? " late" : ""}">${temas}</span><div class="k-btns">${btns}</div></div>
  </article>`;
}

function filtered(kind, recs) {
  const f = S.filtre[kind]; const q = norm(f.q); const qd = f.q.replace(/\D/g, "");
  const out = recs.filter((r) =>
    (!f.islem || r.islem === f.islem) && (!f.durum || r.durum === f.durum) &&
    (!q || norm([r.ad, r.telefon, r.bolge, r.adres, r.oda, r.not].join(" ")).includes(q) ||
      (qd.length >= 3 && String(r.telefon || "").replace(/\D/g, "").includes(qd))));
  if (f.sira === "temas") out.sort((a, b) => (a.sonTemas || "0000").localeCompare(b.sonTemas || "0000"));
  else if (f.sira === "ad") out.sort((a, b) => String(a.ad).localeCompare(String(b.ad), "tr"));
  else out.sort((a, b) => String(b.guncelleme || "").localeCompare(String(a.guncelleme || "")));
  return out;
}

function buildToolbar(kind) {
  const k = KINDS[kind];
  $(`#tb-${kind}`).innerHTML =
    `<input id="q-${kind}" type="search" placeholder="Ad, telefon, bölge veya notta ara" aria-label="Ara">
     <select id="fi-${kind}" aria-label="İşlem"><option value="">Tüm işlemler</option>${k.islem.map((o) => `<option value="${o[0]}">${o[1]}</option>`).join("")}</select>
     <select id="fd-${kind}" aria-label="Durum"><option value="">Tüm durumlar</option>${OPT.durum.map((o) => `<option value="${o[0]}">${o[1]}</option>`).join("")}</select>
     <select id="fs-${kind}" aria-label="Sıralama"><option value="yeni">Son güncellenen</option><option value="temas">Temas bekleyen önce</option><option value="ad">Ada göre</option></select>`;
  const on = (id, key) => $(id).addEventListener("input", (e) => { S.filtre[kind][key] = e.target.value; renderList(kind); });
  on(`#q-${kind}`, "q"); on(`#fi-${kind}`, "islem"); on(`#fd-${kind}`, "durum"); on(`#fs-${kind}`, "sira");
}

function renderList(kind) {
  const k = KINDS[kind];
  const mine = (S.data[S.uid] && S.data[S.uid][k.coll]) || [];
  $(`#c-${kind}`).textContent = mine.length;
  const stat = (n, t) => `<span><b>${n}</b>${t}</span>`;
  const late = mine.filter((r) => { const d = daysSince(r.sonTemas); return d == null || d >= 30; }).length;
  $(`#stats-${kind}`).innerHTML = [
    stat(mine.length, "kayıt"),
    stat(mine.filter((r) => r.islem === "satilik").length, kind === "alici" ? "satılık arıyor" : "satılık"),
    stat(mine.filter((r) => r.islem === "kiralik").length, kind === "alici" ? "kiralık arıyor" : "kiralık"),
    stat(mine.filter((r) => r.durum === "sicak").length, "sıcak"),
    kind === "satici" ? stat(mine.filter((r) => r.yetki === "yetkili").length, "yetkili portföy") : "",
    stat(late, "30+ gündür temas yok"),
  ].join("");
  const list = $(`#list-${kind}`);
  if (!S.loaded && !mine.length) { list.innerHTML = `<div class="empty"><strong>Kayıtlar yükleniyor…</strong></div>`; return; }
  if (!mine.length) {
    list.innerHTML = `<div class="empty"><strong>Henüz ${k.tekil} kaydınız yok</strong>Formdan ilk ${k.tekil} kaydınızı ekleyin. Ad, telefon ve işlem türü yeterli, diğer bilgileri sonra tamamlayabilirsiniz.</div>`;
    return;
  }
  const recs = filtered(kind, mine);
  const pool = (S.data[S.uid] && S.data[S.uid][kind === "alici" ? "saticilar" : "alicilar"]) || [];
  list.innerHTML = recs.length ? recs.map((r) => card(kind, r, { matchPool: pool })).join("") : `<div class="empty"><strong>Aramaya uyan kayıt yok</strong>Filtreleri temizleyip tekrar bakın.</div>`;
}

async function onListClick(kind, e) {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const act = b.dataset.act, id = b.dataset.id;
  const coll = KINDS[kind].coll;
  const rec = ((S.data[S.uid] && S.data[S.uid][coll]) || []).find((r) => r.id === id);
  if (act === "edit" && rec) {
    S.edit[kind] = id; fillForm(kind, rec);
    $(`#form-${kind}-title`).textContent = `${rec.ad} · düzenleniyor`;
    $(`#save-${kind}`).textContent = "Güncelle"; $(`#cancel-${kind}`).hidden = false; setMsg(kind, "");
    renderList(kind);
    $(`#form-${kind}-wrap`).scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    $(`#${kind}-ad`).focus({ preventScroll: true });
    return;
  }
  if (act === "del") { S.confirmDel = id; renderList(kind); return; }
  if (act === "del-no") { S.confirmDel = null; renderList(kind); return; }
  const ref = doc(db, "kayitlar", S.uid, coll, id);
  try {
    if (act === "del-yes") { S.confirmDel = null; if (S.edit[kind] === id) resetForm(kind); setMsg(kind, "Kayıt silindi.", "ok"); await deleteDoc(ref); }
    if (act === "touch") { b.disabled = true; await updateDoc(ref, { sonTemas: localToday(), guncelleme: new Date().toISOString() }); }
  } catch (err) { setMsg(kind, hataMetni(err), "err"); renderList(kind); }
}

// ---------------------------------------------------------------- Bölgeler
function renderRegions() {
  const mine = (S.bolgeler[S.uid] && S.bolgeler[S.uid].liste) || [];
  const owners = {};
  for (const [uid, b] of Object.entries(S.bolgeler)) for (const r of b.liste || []) {
    const key = norm(r); (owners[key] = owners[key] || { ad: r, uids: [] }).uids.push(uid);
  }
  $("#my-regions").innerHTML = mine.length
    ? mine.map((r, i) => `<span class="chip">${esc(r)}${owners[norm(r)] && owners[norm(r)].uids.length > 1 ? ' <span class="conflict">ortak</span>' : ""}<button type="button" data-i="${i}" aria-label="${esc(r)} bölgesini kaldır">✕</button></span>`).join("")
    : `<span class="msg">Henüz bölge eklemediniz.</span>`;
  const rows = Object.values(owners).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  $("#all-regions").innerHTML = rows.length
    ? `<table><thead><tr><th>Bölge</th><th>Danışman</th></tr></thead><tbody>${rows.map((o) =>
        `<tr><td>${esc(o.ad)}${o.uids.length > 1 ? ' <span class="conflict">● çakışma</span>' : ""}</td><td>${o.uids.map((u) => esc(nameOf(u))).join(", ")}</td></tr>`).join("")}</tbody></table>`
    : `<div class="empty"><strong>Henüz bölge sahiplenilmedi</strong>Danışmanlar bölgelerini ekledikçe burada görünür.</div>`;
  $("#bolge-listesi").innerHTML = rows.map((o) => `<option value="${esc(o.ad)}"></option>`).join("");
}
async function saveRegions(list) {
  try { await setDoc(doc(db, "bolgeler", S.uid), { ad: S.ad, liste: list, guncelleme: new Date().toISOString() }); }
  catch (err) { mesaj("region-msg", hataMetni(err), "err"); }
}

// ---------------------------------------------------------------- Ofis (broker)
function renderOffice() {
  if (!S.isBroker) return;
  const uids = Object.keys(S.data);
  const rows = uids.map((u) => {
    const a = S.data[u].alicilar || [], s = S.data[u].saticilar || [];
    const all = a.concat(s);
    const late = all.filter((r) => { const d = daysSince(r.sonTemas); return d == null || d >= 30; }).length;
    return { u, a: a.length, s: s.length, y: s.filter((r) => r.yetki === "yetkili").length, h: all.filter((r) => r.durum === "sicak").length, late, b: ((S.bolgeler[u] && S.bolgeler[u].liste) || []).join(", ") };
  }).sort((x, y) => (y.a + y.s) - (x.a + x.s));
  const tot = rows.reduce((t, r) => ({ a: t.a + r.a, s: t.s + r.s, y: t.y + r.y, h: t.h + r.h, late: t.late + r.late }), { a: 0, s: 0, y: 0, h: 0, late: 0 });
  $("#ofis-summary").innerHTML = rows.length
    ? `<table><thead><tr><th>Danışman</th><th class="n">Alıcı</th><th class="n">Satıcı</th><th class="n">Yetkili portföy</th><th class="n">Sıcak</th><th class="n">30+ gün temassız</th><th>Bölgeler</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(nameOf(r.u))}</td><td class="n">${r.a}</td><td class="n">${r.s}</td><td class="n">${r.y}</td><td class="n">${r.h}</td><td class="n">${r.late}</td><td>${esc(r.b) || '<span class="msg">—</span>'}</td></tr>`).join("")}
      <tr><td><b>Toplam</b></td><td class="n"><b>${tot.a}</b></td><td class="n"><b>${tot.s}</b></td><td class="n"><b>${tot.y}</b></td><td class="n"><b>${tot.h}</b></td><td class="n"><b>${tot.late}</b></td><td></td></tr></tbody></table>`
    : `<div class="empty"><strong>Henüz kayıt giren danışman yok</strong>Danışmanlar ilk kayıtlarını girdiğinde burada listelenir.</div>`;
  const A = allRecs("alicilar"), Sx = allRecs("saticilar");
  const pairs = [];
  for (const a of A) for (const s of Sx) if (a.uid !== s.uid && matches(a, s)) pairs.push([a, s]);
  $("#ofis-matches").innerHTML = pairs.length
    ? `<table><thead><tr><th>Alıcı</th><th>Danışmanı</th><th>Satıcı / mülk</th><th>Danışmanı</th><th class="n">Bütçe</th><th class="n">Fiyat</th></tr></thead><tbody>
      ${pairs.slice(0, 60).map(([a, s]) => `<tr><td>${esc(a.ad)}<br><span class="msg">${esc(label(KINDS.alici.islem, a.islem))} · ${esc(a.bolge)}</span></td><td>${esc(nameOf(a.uid))}</td><td>${esc(s.ad)}<br><span class="msg">${esc(s.adres || s.bolge)}</span></td><td>${esc(nameOf(s.uid))}</td><td class="n">${a.butce ? money.format(a.butce) : "—"}</td><td class="n">${s.fiyat ? money.format(s.fiyat) : "—"}</td></tr>`).join("")}</tbody></table>${pairs.length > 60 ? `<p class="msg">İlk 60 eşleşme gösteriliyor (toplam ${pairs.length}).</p>` : ""}`
    : `<div class="empty"><strong>Şu an danışmanlar arası eşleşme yok</strong>Bölge ve işlem türü uyuşan alıcı ve satıcılar farklı danışmanlarda olduğunda burada çıkar.</div>`;
  if (!S.ofisUid || !S.data[S.ofisUid]) S.ofisUid = rows[0] ? rows[0].u : "";
  $("#ofis-uid").innerHTML = rows.map((r) => `<option value="${esc(r.u)}"${r.u === S.ofisUid ? " selected" : ""}>${esc(nameOf(r.u))}</option>`).join("");
  const d = S.data[S.ofisUid] || {};
  for (const kind of ["alici", "satici"]) {
    const recs = (d[KINDS[kind].coll] || []).slice().sort((x, y) => String(y.guncelleme || "").localeCompare(String(x.guncelleme || "")));
    const pool = allRecs(kind === "alici" ? "saticilar" : "alicilar");
    $(`#ofis-${kind}`).innerHTML = recs.length ? recs.map((r) => card(kind, r, { readOnly: true, matchPool: pool, showOwner: true })).join("") : `<div class="empty">Kayıt yok.</div>`;
  }
}

// ---------------------------------------------------------------- Danışmanlar (broker)
function davetMetni() {
  const adres = location.origin + location.pathname.replace(/index\.html$/, "");
  return `Merhaba, KW Metsa Müşteri Defteri'ne davetlisiniz.\n1) ${adres} adresini açın.\n2) "Hesap oluştur" ile bu e-posta adresinizle kaydolun.\n3) Gelen e-postadaki doğrulama bağlantısına tıklayın.\n4) Telefonunuzda "Ana ekrana ekle" ile uygulama gibi kullanın.`;
}
function renderDanismanlar() {
  if (!S.isBroker) return;
  const kayitliEmails = new Set(Object.values(S.kayitlar).map((k) => lowerEmail(k.email)));
  const list = S.danismanlar.slice().sort((a, b) => String(a.ad || a.id).localeCompare(String(b.ad || b.id), "tr"));
  $("#dan-list").innerHTML = list.length
    ? `<table><thead><tr><th>Danışman</th><th>Durum</th><th></th></tr></thead><tbody>${list.map((d) =>
        `<tr><td><b>${esc(d.ad || "—")}</b><br><span class="msg">${esc(d.id)}</span></td>
         <td><span class="pill ${d.aktif ? "aktif" : "kapali"}">${d.aktif ? "Aktif" : "Kapalı"}</span><br><span class="msg">${kayitliEmails.has(d.id) ? "Kayıt girmiş" : "Henüz kayıt yok"}</span></td>
         <td><div class="k-btns"><button class="small" data-dan="toggle" data-id="${esc(d.id)}">${d.aktif ? "Erişimi kapat" : "Erişimi aç"}</button></div></td></tr>`).join("")}</tbody></table>`
    : `<div class="empty"><strong>Henüz danışman eklenmedi</strong>Soldaki formdan ilk danışmanınızın e-postasını ekleyin.</div>`;
}
function danismanBagla() {
  $("#davet-metni").textContent = davetMetni();
  $("#davet-kopyala").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(davetMetni()); e.target.textContent = "Kopyalandı"; }
    catch { const r = document.createRange(); r.selectNodeContents($("#davet-metni")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); e.target.textContent = "Metin seçildi"; }
    setTimeout(() => (e.target.textContent = "Mesajı kopyala"), 1500);
  });
  $("#dan-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = lowerEmail($("#dan-email").value);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { mesaj("dan-msg", "Geçerli bir e-posta yazın.", "err"); return; }
    try {
      await setDoc(doc(db, "danismanlar", email), { ad: $("#dan-ad").value.trim(), aktif: true, eklenme: new Date().toISOString() });
      $("#dan-form").reset(); mesaj("dan-msg", "Eklendi. Davet mesajını danışmana gönderin.", "ok");
    } catch (err) { mesaj("dan-msg", hataMetni(err), "err"); }
  });
  $("#dan-list").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-dan]"); if (!b) return;
    const d = S.danismanlar.find((x) => x.id === b.dataset.id); if (!d) return;
    b.disabled = true;
    try { await updateDoc(doc(db, "danismanlar", d.id), { aktif: !d.aktif }); }
    catch (err) { mesaj("dan-msg", hataMetni(err), "err"); b.disabled = false; }
  });
}

// ---------------------------------------------------------------- Görünümler
const VIEWS = { alicilar: "alici", saticilar: "satici", bolgeler: "bolge", ofis: "ofis", danismanlar: "danisman" };
function route() {
  let v = VIEWS[location.hash.slice(1)] || "alici";
  if ((v === "ofis" || v === "danisman") && !S.isBroker) v = "alici";
  S.view = v;
  for (const x of ["alici", "satici", "bolge", "ofis", "danisman"]) $(`#view-${x}`).hidden = x !== v;
  $$("#tabs a").forEach((a) => { if (a.dataset.v === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
}
let renderPlan = 0;
function render() {
  if (renderPlan) return;
  renderPlan = requestAnimationFrame(() => {
    renderPlan = 0;
    renderList("alici"); renderList("satici"); renderRegions(); renderOffice(); renderDanismanlar();
  });
}
function banner(text) { const b = $("#banner"); b.textContent = text || ""; b.hidden = !text; }

// ---------------------------------------------------------------- Veri
function onErr(err) {
  S.loaded = true;
  banner(err && err.code === "permission-denied" ? "Erişiminiz kapatılmış olabilir. Çıkış yapıp tekrar girin." : "Kayıtlar şu an güncellenemiyor. İnternet bağlantınızı kontrol edin.");
  render();
}
function watchAgent(uid) {
  if (S.subs[uid]) return; S.subs[uid] = true;
  S.data[uid] = S.data[uid] || { alicilar: [], saticilar: [] };
  for (const c of ["alicilar", "saticilar"]) {
    S.unsubs.push(onSnapshot(collection(db, "kayitlar", uid, c), (snap) => {
      S.data[uid][c] = snap.docs.map((d) => ({ id: d.id, uid, ...d.data() }));
      if (uid === S.uid) S.loaded = true;
      render();
    }, onErr));
  }
}

let arayuzKuruldu = false;
function arayuzuKur() {
  if (arayuzKuruldu) return; arayuzKuruldu = true;
  buildForm("alici"); buildForm("satici"); buildToolbar("alici"); buildToolbar("satici");
  $("#list-alici").addEventListener("click", (e) => onListClick("alici", e));
  $("#list-satici").addEventListener("click", (e) => onListClick("satici", e));
  $("#ofis-uid").addEventListener("change", (e) => { S.ofisUid = e.target.value; renderOffice(); });
  $("#region-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("#region-input"); const v = inp.value.trim().replace(/\s+/g, " ");
    if (!v) return;
    const mine = (S.bolgeler[S.uid] && S.bolgeler[S.uid].liste) || [];
    if (mine.some((r) => norm(r) === norm(v))) { mesaj("region-msg", "Bu bölge zaten listenizde."); return; }
    const other = Object.entries(S.bolgeler).find(([u, b]) => u !== S.uid && (b.liste || []).some((r) => norm(r) === norm(v)));
    mesaj("region-msg", other ? `Not: ${nameOf(other[0])} de bu bölgeyi çalışıyor. Broker'la netleştirin.` : "");
    inp.value = ""; saveRegions(mine.concat(v));
  });
  $("#my-regions").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]"); if (!b) return;
    const list = ((S.bolgeler[S.uid] && S.bolgeler[S.uid].liste) || []).slice();
    list.splice(Number(b.dataset.i), 1); saveRegions(list);
  });
  danismanBagla();
  window.addEventListener("hashchange", route);
  $("#surum").textContent = "· sürüm " + SURUM;
}

function uygulamayiAc() {
  arayuzuKur();
  $("#who").textContent = S.ad + (S.isBroker ? " · Broker" : "");
  $$(".broker-only").forEach((el) => (el.hidden = !S.isBroker));
  $("#alt-baslik").textContent = S.isBroker ? "Broker görünümü: tüm danışmanların defterlerini görürsünüz." : "Kayıtlarınızı yalnızca siz ve ofis broker'ı görür.";
  goster("app"); route(); render();

  watchAgent(S.uid);
  S.unsubs.push(onSnapshot(collection(db, "bolgeler"), (snap) => {
    const next = {};
    snap.docs.forEach((d) => { const x = d.data(); next[d.id] = { ad: x.ad || "", liste: Array.isArray(x.liste) ? x.liste.map(String) : [] }; });
    S.bolgeler = next; render();
  }, onErr));
  if (S.isBroker) {
    S.unsubs.push(onSnapshot(collection(db, "kayitlar"), (snap) => {
      const next = {};
      snap.docs.forEach((d) => { next[d.id] = d.data(); watchAgent(d.id); });
      S.kayitlar = next; ozetiGuncelle().catch(() => {}); render();
    }, onErr));
    S.unsubs.push(onSnapshot(collection(db, "danismanlar"), (snap) => {
      S.danismanlar = snap.docs.map((d) => ({ id: d.id, ...d.data() })); render();
    }, onErr));
  } else {
    S.unsubs.push(onSnapshot(doc(db, "kayitlar", S.uid), (snap) => {
      if (snap.exists()) S.kayitlar = { [S.uid]: snap.data() };
      ozetiGuncelle().catch(() => {});
    }, onErr));
  }
}
function uygulamayiKapat() {
  S.unsubs.forEach((u) => { try { u(); } catch {} });
  Object.assign(S, { unsubs: [], subs: {}, data: {}, kayitlar: {}, bolgeler: {}, danismanlar: [], user: null, uid: null, isBroker: false, loaded: false, edit: { alici: null, satici: null } });
  ozetYazildi = false;
  banner("");
  if (arayuzKuruldu) { $("#form-alici").reset(); $("#form-satici").reset(); }
}

// ---------------------------------------------------------------- Ana ekrana ekleme
function kurulumBagla() {
  let olay = null;
  const kapali = () => { try { return localStorage.getItem("kurBannerKapali") === "1"; } catch { return false; } };
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); olay = e;
    if (!kapali() && !standalone) $("#kur-banner").hidden = false;
  });
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios && !standalone && !kapali()) {
    $("#kur-banner span").textContent = "Telefonunuza eklemek için Safari'de Paylaş düğmesine, sonra \"Ana Ekrana Ekle\"ye dokunun.";
    $("#kur-btn").hidden = true; $("#kur-banner").hidden = false;
  }
  $("#kur-btn").addEventListener("click", async () => { if (!olay) return; olay.prompt(); await olay.userChoice; olay = null; $("#kur-banner").hidden = true; });
  $("#kur-kapat").addEventListener("click", () => { $("#kur-banner").hidden = true; try { localStorage.setItem("kurBannerKapali", "1"); } catch {} });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

// ---------------------------------------------------------------- Başlat
kurulumBagla();
if (!yapilandirildi) {
  goster("d-ayar");
} else {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  auth.languageCode = "tr";
  try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
  catch { db = initializeFirestore(app, { localCache: memoryLocalCache() }); }
  // Yalnızca bilgisayarda test için: http://localhost/...?emu=1 yerel Firebase emülatörüne bağlanır.
  if (new URLSearchParams(location.search).has("emu") && ["localhost", "127.0.0.1"].includes(location.hostname)) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8085);
  }
  authBagla();
  onAuthStateChanged(auth, (user) => { if (!user) uygulamayiKapat(); ekranSec(user); });
}
