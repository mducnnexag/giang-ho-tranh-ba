/** Trang quản trị, gói trong một tệp HTML. {{nonce}} và {{xacNhan}} được thay lúc gửi đi. Khóa chỉ nằm trong bộ nhớ trang, tải lại là phải nhập lại. */
export const ADMIN_PAGE = String.raw`<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Quản trị Giang Hồ Tranh Bá</title>
<link rel="icon" href="data:,">
<style nonce="{{nonce}}">
:root { --ink: #1d2b2a; --soft: #4c5c58; --paper: #f3f1e3; --line: #b9bfa9; --seal: #a92b20; --jade: #1f6a5a; }
* { box-sizing: border-box; }
body { margin: 0; background: #d5dccb; color: var(--ink); font: 400 16px/1.5 system-ui, sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 20px 16px 48px; }
main, #trong { display: grid; gap: 14px; }
h1 { font-size: 24px; margin: 0; } h2 { font-size: 18px; margin: 0 0 8px; }
p { margin: 0 0 10px; }
section, form { background: var(--paper); border-radius: 10px; padding: 16px; }
[hidden] { display: none !important; }
label { display: grid; gap: 4px; font-weight: 600; margin-bottom: 10px; }
input, textarea { font: inherit; width: 100%; min-height: 44px; padding: 8px 12px; border: 1.5px solid #7d8a7c; border-radius: 8px; background: #fffdf4; color: inherit; }
button { font: inherit; font-weight: 600; min-height: 44px; padding: 6px 16px; border: 0; border-radius: 8px; background: var(--jade); color: #fff; cursor: pointer; }
button.danger { background: var(--seal); } button.plain { background: none; color: var(--jade); box-shadow: inset 0 0 0 1.5px var(--jade); }
button:disabled { background: #65756f; color: #fff; box-shadow: none; cursor: default; }
:focus-visible { outline: 3px solid var(--seal); outline-offset: 2px; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 20px; margin: 0 0 12px; }
dt { color: var(--soft); } dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
ul { list-style: none; margin: 0; padding: 0; max-height: 360px; overflow: auto; }
li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0; border-top: 1px solid var(--line); }
li span { overflow-wrap: anywhere; } li small { color: var(--soft); margin-left: 8px; } li button { flex: none; }
.warn { color: var(--seal); font-weight: 600; }
#tin { position: sticky; bottom: 12px; margin: 0; padding: 10px 16px; border-radius: 8px; background: var(--ink); color: #fdf8e8; font-weight: 600; }
#tin.bad { background: var(--seal); } #tin:empty { display: none; }
</style>
</head>
<body>
<main>
<h1>Quản trị Giang Hồ Tranh Bá</h1>
<form id="vao">
  <label>Khóa quản trị<input id="khoa" type="password" autocomplete="current-password" required></label>
  <button>Vào</button>
</form>
<div id="trong" hidden>
<section>
  <h2>Số liệu</h2>
  <p id="hong" class="warn" hidden>Máy chủ không mở được dữ liệu đang lưu nên game tạm đóng cửa. Hãy tải bản đang lưu về giữ lại, rồi nạp bản sao lưu gần nhất.</p>
  <p id="lon" class="warn" hidden></p>
  <p id="viec" class="warn" hidden></p>
  <dl>
    <dt>Người chơi</dt><dd id="nguoi"></dd>
    <dt>Đang online</dt><dd id="online"></dd>
    <dt>Dòng đã ghi hôm nay</dt><dd id="ghi"></dd>
    <dt>Thức dậy gần nhất</dt><dd id="thuc"></dd>
  </dl>
  <p>Số dòng đã ghi đếm lại từ đầu lúc 7 giờ sáng, giờ Việt Nam.</p>
  <button class="plain" id="xem">Xem lại số liệu</button>
</section>
<section>
  <h2>Thông báo cho cả thế giới</h2>
  <label>Nội dung<textarea id="loi" maxlength="200" rows="2"></textarea></label>
  <button id="gui">Gửi thông báo</button>
</section>
<section>
  <h2>Người chơi</h2>
  <label>Tìm theo tên hoặc mã số<input id="tim" autocomplete="off"></label>
  <ul id="ds"></ul>
</section>
<section>
  <h2>Sao lưu</h2>
  <p class="warn">Giữ kín tệp sao lưu. Bên trong có bản băm mã khôi phục của mọi người chơi.</p>
  <button id="tai">Tải toàn bộ dữ liệu</button>
</section>
<section>
  <h2>Nạp lại từ tệp sao lưu</h2>
  <p>Toàn bộ thế giới hiện tại sẽ bị thay bằng dữ liệu trong tệp. Trước khi ghi đè, trang tự tải về một bản sao lưu của lúc này.</p>
  <label>Tệp sao lưu<input id="tep" type="file" accept=".json,application/json"></label>
  <p id="tom" role="status"></p>
  <label>Gõ {{xacNhan}} để xác nhận<input id="chac" autocomplete="off" autocapitalize="characters"></label>
  <button class="danger" id="nap" disabled>Ghi đè thế giới</button>
</section>
</div>
<p id="tin" role="status"></p>
</main>
<script nonce="{{nonce}}">
"use strict";
var $ = function (id) { return document.getElementById(id); };
var key = "", players = [], file = null, busy = false;
var nf = new Intl.NumberFormat("vi-VN");

function say(text, bad) { $("tin").textContent = text; $("tin").className = bad ? "bad" : ""; }

async function call(path, body) {
  var r;
  try {
    r = await fetch("/quan-tri/" + path, {
      method: body ? "POST" : "GET", cache: "no-store", credentials: "omit", redirect: "error",
      headers: Object.assign({ Authorization: "Bearer " + key }, body ? { "Content-Type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) { throw new Error("Không nối được máy chủ."); }
  var v = await r.json().catch(function () { return null; });
  if (r.status === 401 || r.status === 429) lock();
  if (!r.ok || !v) throw new Error((v && v.loi) || "Máy chủ báo lỗi " + r.status + ".");
  return v;
}

/** Mỗi lúc chỉ làm một việc, lỗi thì báo ra dưới cùng. */
async function run(work) {
  if (busy) return;
  busy = true;
  try { await work(); } catch (e) { say(e.message, true); }
  busy = false;
}

function lock() { key = ""; $("trong").hidden = true; $("vao").hidden = false; }

function list() {
  var q = $("tim").value.trim().toLocaleLowerCase("vi");
  $("ds").replaceChildren.apply($("ds"), players.filter(function (p) { return !q || p.ten.toLocaleLowerCase("vi").includes(q) || String(p.id) === q; }).map(function (p) {
    var li = document.createElement("li"), name = document.createElement("span"), note = document.createElement("small"), b = document.createElement("button");
    name.textContent = p.ten;
    note.textContent = "số " + p.id + (p.khoa ? ", đang bị khóa" : "");
    name.append(note);
    b.textContent = p.khoa ? "Mở khóa" : "Khóa";
    b.className = p.khoa ? "plain" : "danger";
    b.setAttribute("aria-label", b.textContent + " " + p.ten);
    b.onclick = function () { run(async function () {
      if (!p.khoa && !confirm("Khóa " + p.ten + "? Người này sẽ không vào game được cho tới khi bạn mở lại.")) return;
      await call("khoa", { id: p.id, khoa: !p.khoa });
      p.khoa = !p.khoa;
      list();
      say((p.khoa ? "Đã khóa " : "Đã mở khóa ") + p.ten + ".");
    }); };
    li.append(name, b);
    return li;
  }));
}

async function stats() {
  var s = await call("so-lieu");
  players = s.nguoi;
  $("nguoi").textContent = nf.format(players.length);
  $("online").textContent = nf.format(s.online);
  $("ghi").textContent = nf.format(s.daGhi) + " / " + nf.format(s.hanMuc) + " (" + Math.round(100 * s.daGhi / s.hanMuc) + "%)";
  $("thuc").textContent = new Date(s.thucTu).toLocaleString("vi-VN");
  $("hong").hidden = !s.hong;
  $("lon").hidden = !s.quaLon.length;
  $("lon").textContent = "Dòng dữ liệu số " + s.quaLon.join(", ") + " quá lớn nên chưa lưu được. Hãy tải bản sao lưu về ngay.";
  $("viec").hidden = !s.viecLoi.length;
  $("viec").textContent = "Có việc bị bỏ qua vì lỗi, hãy gửi dòng này cho người viết game: " + s.viecLoi.join(" | ");
  list();
}

async function download() {
  var b = await call("sao-luu"), a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: "application/json" }));
  a.download = "giang-ho-sao-luu-" + new Date(b.luc).toLocaleString("sv-SE").replace(/[: ]/g, "-") + ".json";
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  return a.download;
}

function ready() { $("nap").disabled = !file || $("chac").value.trim().normalize("NFC") !== "{{xacNhan}}"; }

$("vao").onsubmit = function (e) {
  e.preventDefault();
  run(async function () {
    var k = $("khoa").value.trim();
    if (!/^[\x21-\x7e]+$/.test(k)) throw new Error("Khóa quản trị không có dấu tiếng Việt và không có dấu cách.");
    key = k;
    await stats();
    $("khoa").value = "";
    $("vao").hidden = true;
    $("trong").hidden = false;
    say("");
  });
};
$("xem").onclick = function () { run(async function () { await stats(); say("Đã cập nhật số liệu."); }); };
$("tim").oninput = list;
$("tai").onclick = function () { run(async function () { say("Đã tải " + (await download()) + ". Hãy cất ở nơi chỉ mình bạn mở được."); }); };
$("gui").onclick = function () { run(async function () {
  var t = $("loi").value.trim();
  if (!t) throw new Error("Hãy viết nội dung thông báo.");
  await call("thong-bao", { noiDung: t });
  $("loi").value = "";
  say("Đã gửi thông báo.");
}); };
$("tep").onchange = async function () {
  file = null;
  $("tom").textContent = "";
  var f = $("tep").files[0];
  if (f) try {
    var v = JSON.parse(await f.text());
    if (v.loai !== "giang-ho-sao-luu" || !Array.isArray(v.dong)) throw new Error();
    file = v;
    $("tom").textContent = "Bản sao lưu lúc " + new Date(v.luc).toLocaleString("vi-VN") + ", " + v.dong.length + " dòng.";
  } catch (e) { $("tom").textContent = "Tệp này không phải bản sao lưu của game, hoặc đã hỏng."; }
  ready();
};
$("chac").oninput = ready;
$("nap").onclick = function () { run(async function () {
  var saved = await download();
  await call("nap", { xacNhan: $("chac").value.trim().normalize("NFC"), saoLuu: file });
  file = null;
  $("tep").value = $("chac").value = $("tom").textContent = "";
  ready();
  await stats();
  say("Đã nạp xong. Bản trước khi ghi đè nằm trong tệp " + saved + ".");
}); };
</script>
</body>
</html>
`;
