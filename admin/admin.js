"use strict";

const form = document.querySelector("#editor");
const fields = form.elements;
const fieldset = form.querySelector("fieldset");
const status = document.querySelector("#status");
const publish = document.querySelector("#publish");
const dialog = document.querySelector("#publish-dialog");
const save = form.querySelector('button[type="submit"]');
const logout = document.querySelector("#logout");
const editing = document.querySelector("#editing");
const githubLogin = document.querySelector("#github-login");
const githubPages = location.hostname === "thiepcuoi-lananh-dohai.github.io";
const siteRoot = new URL(githubPages ? "../" : "/thiep/", location.href);
const parser = new DOMParser();
const selectedPhotos = new Map();
let github;
let state;
let cover;
let details;
let dirty = false;
let saving = false;
let pendingImages = 0;
const giftRoles = {
  bride: { label: "Cô dâu", filename: "qr-co-dau.png" },
  groom: { label: "Chú rể", filename: "qr-chu-re.png" }
};
const defaultGiftMessage = "Nếu bạn muốn gửi quà mừng, có thể quét mã QR bên dưới.";
const familyInputs = [...form.querySelectorAll("[data-family-input]")];
const familyTemplate = document.querySelector("#family-section-template");
const giftEditorTemplate = document.querySelector("#gift-editor-template");
const giftBoxTemplate = document.querySelector("#gift-box-template");
const giftEditors = Object.entries(giftRoles).map(([role, { label }]) => {
  const card = giftEditorTemplate.content.firstElementChild.cloneNode(true);
  card.dataset.giftEditor = role;
  card.querySelector("h3").textContent = label;
  document.querySelector("#gift-editors").append(card);
  return {
    role,
    image: "",
    file: card.querySelector('input[type="file"]'),
    preview: card.querySelector(".qr-preview"),
    clear: card.querySelector(".qr-preview button"),
    status: card.querySelector(".qr-feedback"),
    inputs: Object.fromEntries([...card.querySelectorAll("[data-gift-input]")].map((input) => [input.dataset.giftInput, input]))
  };
});

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle("error", error);
}

function refreshButtons() {
  publish.disabled = dirty || pendingImages > 0 || !state?.canPublish;
  publish.title = state?.canPublish ? "Chia sẻ bản đã lưu" : "Phiên chia sẻ tạm thời đã kết thúc hoặc chưa được bật";
  save.disabled = pendingImages > 0;
}

function field(name, labelText, value, { type = "text", limit = 150, rows } = {}) {
  const label = document.createElement("label");
  const input = document.createElement(rows ? "textarea" : "input");
  label.textContent = labelText;
  input.name = name;
  input.value = value;
  input.required = true;
  if (rows) input.rows = rows;
  else input.type = type;
  if (type === "text") input.maxLength = limit;
  label.append(input);
  return label;
}

function textParts(heading) {
  return [...heading.childNodes].map((node) => {
    if (node.nodeName === "BR") return "\n";
    return (node.nodeName === "EM" ? "\n" : "") + node.textContent;
  }).join("").trim();
}

async function preparePhoto(file, format = "image/jpeg", sizes = [2400], maxLength = Infinity) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    for (const size of sizes) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d", { alpha: false });
      context.fillStyle = format === "image/png" ? "#fff" : "#fffdf9";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL(format, .91);
      if (data.startsWith(`data:${format};base64,`) && data.length <= maxLength) return data;
    }
    throw Error("Không chuyển được ảnh sang định dạng của thiệp.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function showGiftPreview(editor, image) {
  editor.image = image;
  editor.preview.hidden = !image;
  const preview = editor.preview.querySelector("img");
  if (image) preview.src = image;
  else preview.removeAttribute("src");
}

function migrateGiftCards(gift) {
  if (!gift || gift.querySelector(".gift-cards")) return;
  const figure = gift.querySelector(".gift-qr");
  const account = gift.querySelector(".gift-account");
  if (!figure || !account) return;

  const page = gift.ownerDocument;
  const cards = page.createElement("div");
  cards.className = "gift-cards";
  for (const [role, { label, filename }] of Object.entries(giftRoles)) {
    const recipient = page.createElement("article");
    recipient.className = "gift-recipient";
    recipient.dataset.giftRecipient = role;
    const title = page.createElement("h3");
    title.textContent = label;
    const photo = figure.cloneNode(true);
    const image = photo.querySelector("img");
    const download = photo.querySelector(".gift-download");
    const info = account.cloneNode(true);
    image.alt = "Mã QR nhận quà";
    download.download = filename;
    if (role === "groom") {
      image.removeAttribute("src");
      download.removeAttribute("href");
      info.querySelectorAll("[data-gift-field]").forEach((item) => { item.textContent = ""; });
      info.hidden = true;
    }
    recipient.hidden = !image.getAttribute("src");
    recipient.append(title, photo, info);
    cards.append(recipient);
  }
  figure.replaceWith(cards);
  account.remove();
}

function drawGiftForm() {
  const gift = details.querySelector("#qua-cuoi");
  migrateGiftCards(gift);
  const cards = gift?.querySelector(".gift-cards");
  if (cards && !gift.querySelector(".gift-box")) {
    const box = details.importNode(giftBoxTemplate.content.firstElementChild, true);
    cards.replaceWith(box);
    box.append(cards);
  }
  fields.giftMessage.value = gift?.querySelector(".gift-message")?.textContent || defaultGiftMessage;
  for (const editor of giftEditors) {
    const recipient = gift?.querySelector(`[data-gift-recipient="${editor.role}"]`);
    for (const [key, input] of Object.entries(editor.inputs)) {
      input.value = recipient?.querySelector(`[data-gift-field="${key}"]`)?.textContent || "";
    }
    editor.file.value = "";
    editor.status.textContent = "";
    showGiftPreview(editor, recipient?.querySelector(".gift-qr img")?.getAttribute("src") || "");
  }
  fields.giftVisible.checked = !!gift && !gift.hidden && giftEditors.some((editor) => editor.image);
}

function updateGift(details, value) {
  const gift = details.querySelector("#qua-cuoi");
  const visible = fields.giftVisible.checked;
  if (visible && !giftEditors.some((editor) => editor.image)) throw Error("Hãy tải ít nhất một ảnh QR trước khi bật mục Quà cưới.");
  if (visible && !gift?.querySelector(".gift-cards")) throw Error("Bản thiệp chưa có khung Quà cưới.");
  if (!gift) return;
  gift.hidden = !visible;
  gift.querySelector(".gift-message").textContent = (visible && value("giftMessage")) || defaultGiftMessage;
  for (const editor of giftEditors) {
    const recipient = gift.querySelector(`[data-gift-recipient="${editor.role}"]`);
    if (!recipient) continue;
    const image = visible ? editor.image : "";
    const photo = recipient.querySelector(".gift-qr img");
    const download = recipient.querySelector(".gift-download");
    recipient.hidden = !image;
    if (image) {
      photo.src = image;
      download.href = image;
    } else {
      photo.removeAttribute("src");
      download.removeAttribute("href");
    }
    for (const [key, input] of Object.entries(editor.inputs)) {
      const field = recipient.querySelector(`[data-gift-field="${key}"]`);
      field.textContent = image ? input.value.trim() : "";
      field.parentElement.hidden = !field.textContent;
    }
    recipient.querySelector(".gift-account").hidden = !recipient.querySelector(".gift-account div:not([hidden])");
  }
}

function buildPhotos() {
  const grouped = new Map();
  const roles = [
    [cover, ".hero-photo img", "Ảnh bìa"],
    [details, ".photo-pair img", "Ảnh trong lời mời"],
    [details, ".story-photo img", "Ảnh câu chuyện"],
    [details, ".album-card img", "Album"],
    [details, ".footer .farewell", "Ảnh lời cảm ơn"]
  ];
  for (const [page, selector, label] of roles) {
    [...page.querySelectorAll(selector)].forEach((image, index) => {
      const source = image.getAttribute("src");
      const positions = grouped.get(source) || [];
      positions.push(selector.includes("farewell") ? label : label + " " + (index + 1));
      grouped.set(source, positions);
    });
  }

  const photos = document.querySelector("#photos");
  photos.replaceChildren();
  for (const [source, positions] of grouped) {
    const card = document.createElement("article");
    card.className = "photo";
    const thumb = document.createElement("img");
    thumb.src = github ? github.photoUrl(source, state.revision) : new URL(source, siteRoot);
    thumb.alt = positions.join(", ");
    thumb.loading = "lazy";
    const label = document.createElement("label");
    label.textContent = positions.join(" · ");
    const filePicker = document.createElement("input");
    filePicker.type = "file";
    filePicker.accept = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
    const info = document.createElement("p");
    filePicker.addEventListener("change", async () => {
      const file = filePicker.files[0];
      if (!file) return;
      pendingImages++;
      filePicker.disabled = true;
      refreshButtons();
      try {
        const image = await preparePhoto(file);
        selectedPhotos.set(source, image.split(",")[1]);
        thumb.src = image;
        info.textContent = "Ảnh mới đã sẵn sàng";
        dirty = true;
        message("Bản chỉnh sửa chưa được lưu.");
      } catch {
        info.textContent = "Không đọc được ảnh. Bro thử JPG, PNG hoặc WebP.";
        filePicker.value = "";
      } finally {
        filePicker.disabled = false;
        pendingImages--;
        refreshButtons();
      }
    });
    label.append(filePicker);
    card.append(thumb, label, info);
    const caption = [...details.querySelectorAll(".album-card")].find((item) => item.getAttribute("href") === source)?.querySelector(".photo-caption");
    if (caption) card.append(field("caption:" + source, "Chú thích trong album", caption.textContent, { limit: 100 }));
    photos.append(card);
  }
}

function drawEditor(snapshot) {
  state = snapshot;
  cover = parser.parseFromString(snapshot.cover, "text/html");
  details = parser.parseFromString(snapshot.details, "text/html");
  const names = cover.querySelectorAll("#ten-cap-doi span:not(.amp)");
  fields.bride.value = names[0].textContent;
  fields.groom.value = names[1].textContent;
  fields.date.value = cover.querySelector(".hero-date").dateTime;
  fields.time.value = details.querySelector("#wedding-start").textContent;
  fields.venue.value = details.querySelector(".venue").textContent;
  const address = details.querySelector(".event-address");
  fields.address.value = address.dataset.address || (address.textContent.startsWith("Đón khách lúc ") ? "" : address.textContent);
  fields.map.value = details.querySelector(".event-copy .actions a[href^='https://']")?.getAttribute("href") || "";
  fields.invitation.value = details.querySelector("#loi-moi h2 + p").textContent;
  fields.thanks.value = details.querySelector(".footer .signature + p").textContent;
  fields.story.value = textParts(details.querySelector("#story-title"));
  fields.album.value = textParts(details.querySelector("#album-title"));
  for (const input of familyInputs) {
    input.value = details.querySelector(`#hai-gia-dinh [data-family-field="${input.name}"]`)?.textContent || "";
  }

  const milestones = document.querySelector("#milestones");
  milestones.replaceChildren();
  [...details.querySelectorAll(".milestones li")].forEach((item, index) => {
    const entry = document.createElement("div");
    entry.className = "milestone";
    entry.append(
      field("year" + index, "Năm", item.querySelector("time").textContent, { limit: 4 }),
      field("chapter" + index, "Tiêu đề", item.querySelector("h3").textContent),
      field("memory" + index, "Nội dung", item.querySelector("p").textContent, { rows: 3, limit: 1600 })
    );
    entry.querySelector("input").pattern = "[0-9]{4}";
    milestones.append(entry);
  });

  const schedule = document.querySelector("#schedule");
  schedule.replaceChildren();
  [...details.querySelectorAll(".schedule li")].forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "schedule-row";
    const time = item.querySelector("time");
    row.append(
      index ? field("scheduleTime" + index, "Giờ", time.textContent, { type: "time" }) : document.createElement("span"),
      field("scheduleLabel" + index, index ? "Hoạt động" : "Hoạt động lúc đón khách", item.querySelector("span").textContent)
    );
    if (!index) row.firstChild.textContent = "Giờ đón khách";
    schedule.append(row);
  });
  selectedPhotos.clear();
  buildPhotos();
  drawGiftForm();
  dirty = false;
  fieldset.disabled = false;
  refreshButtons();
}

const weekdays = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];

function updateFamilies(details) {
  let family = details.querySelector("#hai-gia-dinh");
  const entries = familyInputs.map((input) => [input.name, input.value.trim()]);
  if (!family) {
    if (!entries.some(([, text]) => text)) return;
    family = details.importNode(familyTemplate.content.firstElementChild, true);
    details.querySelector("#loi-moi").after(family);
  }
  for (const [name, text] of entries) {
    const field = family.querySelector(`[data-family-field="${name}"]`);
    field.textContent = text;
    field.parentElement.hidden = !text;
  }
  for (const side of family.querySelectorAll(".family-side")) {
    side.hidden = !side.querySelector("p:not([hidden])");
  }
  family.hidden = !family.querySelector(".family-side:not([hidden])");
}

function updateCalendar(details, date, dateText, year, month, day) {
  const table = details.querySelector(".wedding-calendar");
  table.caption.textContent = "Tháng " + month + " năm " + year;
  const body = table.tBodies[0];
  body.replaceChildren();
  const first = (new Date(Date.UTC(year, month - 1)).getUTCDay() + 6) % 7;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  for (let offset = 0; offset < first + last; offset += 7) {
    const row = body.insertRow();
    for (let column = 0; column < 7; column++) {
      const cell = row.insertCell();
      const number = offset + column - first + 1;
      if (number < 1 || number > last) continue;
      if (number === day) {
        const time = details.createElement("time");
        time.dateTime = date;
        time.textContent = number;
        time.setAttribute("aria-label", "Ngày cưới " + dateText);
        cell.append(time);
      } else {
        cell.textContent = number;
      }
    }
  }
}

function buildInvitation(cover, details) {
  const value = (name) => fields.namedItem(name).value.trim();
  for (const input of form.querySelectorAll("[required]")) {
    if (!input.value.trim()) throw Error("Kiểm tra lại mục " + input.labels[0].childNodes[0].textContent + ".");
  }
  const date = value("date");
  const [year, month, day] = date.split("-").map(Number);
  const moment = new Date(date + "T" + value("time") + ":00+07:00");
  const dateText = day + " tháng " + month + " năm " + year;
  const timeLabel = value("time").replace(":", " giờ ");
  const weekday = weekdays[new Date(date + "T00:00:00Z").getUTCDay()];
  const oldDate = cover.querySelector(".hero-date").dateTime;
  const [oldYear, oldMonth, oldDay] = oldDate.split("-").map(Number);
  const oldWeekday = weekdays[new Date(oldDate + "T00:00:00Z").getUTCDay()];
  const oldDateLabel = oldDay + " tháng " + oldMonth + " năm " + oldYear;
  const oldTime = details.querySelector("#wedding-start").textContent;
  const names = cover.querySelectorAll("#ten-cap-doi span:not(.amp)");
  const bride = value("bride");
  const groom = value("groom");
  const pairs = [[names[0].textContent, bride], [names[1].textContent, groom]];
  const changeNames = (text) => {
    const matches = pairs.map(([name]) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return text.replace(new RegExp(matches.join("|"), "g"), (name) => pairs.find(([old]) => old === name)[1]);
  };
  const pair = bride + " & " + groom;
  names[0].textContent = bride;
  names[1].textContent = groom;
  cover.title = pair + " | Thiệp mời cưới";
  details.title = pair + " | Chi tiết lễ cưới";
  for (const page of [cover, details]) {
    page.querySelector('meta[name="description"]').content = "Thiệp mời dự tiệc cưới " + bride + " và " + groom + " vào ngày " + dateText + ".";
    page.querySelectorAll("img[alt]").forEach((image) => { image.alt = changeNames(image.alt); });
  }
  const coverDate = cover.querySelector(".hero-date");
  coverDate.dateTime = date;
  const [yyyy, mm, dd] = date.split("-");
  coverDate.replaceChildren(dd + " ", cover.createElement("i"), " " + mm + " ", cover.createElement("i"), " " + yyyy);
  const monogram = details.querySelector(".monogram");
  const initial = (name) => Array.from(name.split(/\s+/).pop())[0].toLocaleUpperCase("vi");
  const ampersand = details.createElement("span");
  ampersand.textContent = "&";
  monogram.replaceChildren(initial(bride) + " ", ampersand, " " + initial(groom));
  details.querySelectorAll(".signature").forEach((el) => { el.textContent = pair; });
  const invitation = value("invitation");
  details.querySelector("#loi-moi h2 + p").textContent = invitation === details.querySelector("#loi-moi h2 + p").textContent.trim()
    ? changeNames(invitation).replace(oldWeekday + ", " + oldDateLabel, weekday + ", " + oldDateLabel)
      .replace(oldDateLabel, dateText).replace(oldTime.replace(":", " giờ "), timeLabel).replace(oldTime, value("time"))
    : invitation;
  details.querySelector(".footer .signature + p").textContent = value("thanks");
  details.querySelector(".sample-note")?.remove();
  updateFamilies(details);
  updateGift(details, value);
  const setHeading = (selector, heading) => {
    const el = details.querySelector(selector);
    const content = heading.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    const accent = details.createElement("em");
    accent.textContent = content.pop();
    const prefix = content.join(" ");
    el.replaceChildren(...(prefix ? [prefix, selector === "#story-title" ? details.createElement("br") : " "] : []), accent);
  };
  setHeading("#story-title", value("story"));
  setHeading("#album-title", value("album"));
  details.querySelectorAll(".milestones li").forEach((item, index) => {
    const time = item.querySelector("time");
    time.dateTime = time.textContent = value("year" + index);
    item.querySelector("h3").textContent = value("chapter" + index);
    item.querySelector("p").textContent = value("memory" + index);
  });
  details.querySelectorAll(".album-card").forEach((card) => {
    const caption = fields.namedItem("caption:" + card.getAttribute("href"));
    card.querySelector(".photo-caption").textContent = changeNames(caption.value.trim());
  });

  const eventTitle = details.querySelector("#event-title");
  const eventDate = details.createElement("em");
  eventDate.textContent = dateText;
  eventTitle.replaceChildren(weekday, details.createElement("br"), eventDate);
  details.querySelector(".venue").textContent = value("venue");
  const address = details.querySelector(".event-address");
  address.dataset.address = value("address");
  address.textContent = value("address") || "Đón khách lúc " + timeLabel;
  const actions = details.querySelector(".event-copy .actions");
  actions.querySelectorAll("a:not([download])").forEach((link) => link.remove());
  if (value("map")) {
    const url = new URL(value("map"));
    if (url.protocol !== "https:") throw Error("Link bản đồ cần bắt đầu bằng https://.");
    const map = details.createElement("a");
    map.className = "button button-light";
    map.href = url.href;
    map.target = "_blank";
    map.rel = "noopener noreferrer";
    map.textContent = "Mở bản đồ ↗";
    actions.prepend(map);
  }
  details.querySelectorAll(".schedule li").forEach((item, index) => {
    const time = item.querySelector("time");
    const timeValue = index ? value("scheduleTime" + index) : value("time");
    time.dateTime = date + "T" + timeValue + ":00+07:00";
    time.textContent = timeValue;
    item.querySelector("span").textContent = value("scheduleLabel" + index);
  });
  updateCalendar(details, date, dateText, year, month, day);

  const ical = (text) => text.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, "\\$&");
  const stamp = (time) => time.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const uid = state.calendar.match(/^UID:(.+)$/m)?.[1].trim() || "tiec-cuoi@thiep-cuoi.example";
  const sequence = Number(state.calendar.match(/^SEQUENCE:(\d+)/m)?.[1] || 0) + 1;
  const calendarLines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Thiep Cuoi//VI", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", "UID:" + uid, "SEQUENCE:" + sequence, "DTSTAMP:" + stamp(new Date()),
    "DTSTART:" + stamp(moment), "SUMMARY:" + ical("Tiệc cưới " + pair),
    "LOCATION:" + ical([value("venue"), value("address")].filter(Boolean).join(", ")),
    "END:VEVENT", "END:VCALENDAR", ""
  ];
  const encoder = new TextEncoder();
  const calendar = calendarLines.flatMap((line) => {
    const parts = [];
    let part = "";
    for (const char of line) {
      if (encoder.encode(part + char).length > 75) {
        parts.push(part);
        part = " ";
      }
      part += char;
    }
    return [...parts, part];
  }).join("\r\n");

  const serialize = (page) => "<!doctype html>\n" + page.documentElement.outerHTML + "\n";
  return { cover: serialize(cover), details: serialize(details), calendar, photos: Object.fromEntries(selectedPhotos) };
}

async function request(action, data) {
  const response = await fetch("/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Editor-Token": state.token },
    body: JSON.stringify({ ...data, revision: state.revision })
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}

form.addEventListener("input", (event) => {
  if (event.target.type === "file") return;
  dirty = true;
  refreshButtons();
  message("Bản chỉnh sửa chưa được lưu.");
});
for (const editor of giftEditors) {
  editor.file.addEventListener("change", async () => {
    const file = editor.file.files[0];
    if (!file) return;
    pendingImages++;
    editor.file.disabled = true;
    editor.clear.disabled = true;
    refreshButtons();
    try {
      const image = await preparePhoto(file, "image/png", [700, 520, 400, 320], 105000);
      showGiftPreview(editor, image);
      fields.giftVisible.checked = true;
      editor.status.textContent = "Đã chọn ảnh QR. Bấm " + save.textContent + " để áp dụng.";
      dirty = true;
      message("Bản chỉnh sửa chưa được lưu.");
    } catch {
      editor.file.value = "";
      editor.status.textContent = "Không đọc được ảnh QR. Bro thử ảnh đã cắt gọn ở dạng JPG, PNG hoặc WebP.";
    } finally {
      editor.file.disabled = false;
      editor.clear.disabled = false;
      pendingImages--;
      refreshButtons();
    }
  });
  editor.clear.addEventListener("click", () => {
    showGiftPreview(editor, "");
    editor.file.value = "";
    if (!giftEditors.some((item) => item.image)) fields.giftVisible.checked = false;
    editor.status.textContent = "Mã QR sẽ được gỡ khi bro lưu.";
    editor.file.focus();
    dirty = true;
    refreshButtons();
    message("Bản chỉnh sửa chưa được lưu.");
  });
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!state || pendingImages || saving) return;
  saving = true;
  logout.disabled = true;
  fieldset.disabled = true;
  try {
    const changes = buildInvitation(cover.cloneNode(true), details.cloneNode(true));
    message(github ? "Đang lưu lên GitHub…" : "Đang lưu trên máy…");
    const result = github ? await github.save(state, changes) : await request("save", changes);
    drawEditor(result);
    message(github
      ? "Đã lưu lên GitHub. GitHub Pages đang xuất bản, bản mới thường lên sau vài phút."
      : "Đã lưu trên máy. Bro có thể mở bản xem thử hoặc cập nhật link khách.");
  } catch (error) {
    message(error.message, true);
  } finally {
    saving = false;
    logout.disabled = false;
    fieldset.disabled = false;
    refreshButtons();
  }
});
publish.addEventListener("click", () => {
  dialog.querySelector(".gift-disclosure").hidden = !fields.giftVisible.checked;
  dialog.showModal();
});
dialog.addEventListener("close", async () => {
  if (dialog.returnValue !== "publish" || dirty) return;
  fieldset.disabled = true;
  try {
    await request("publish", {});
    message("Đã cập nhật link khách. Mở lại thiệp để xem bản mới.");
  } catch (error) {
    message(error.message, true);
  } finally {
    fieldset.disabled = false;
    refreshButtons();
  }
});
logout.addEventListener("click", async () => {
  if (dirty && !window.confirm("Rời trang và bỏ các thay đổi chưa lưu?")) return;
  if (github) {
    github.disconnect();
    dirty = false;
    window.location.reload();
    return;
  }
  try {
    await request("logout", {});
    dirty = false;
    window.location.assign("/login");
  } catch (error) {
    message(error.message, true);
  }
});
window.addEventListener("beforeunload", (event) => {
  if (dirty || saving) event.preventDefault();
});

document.querySelector("#fonts").href = new URL("assets/fonts/fonts.css", siteRoot);
document.querySelector("#view-invitation").href = siteRoot;

if (githubPages) {
  githubLogin.hidden = false;
  publish.hidden = true;
  save.textContent = "Lưu và đăng lên GitHub";
  const loginForm = githubLogin.querySelector("form");
  const token = loginForm.querySelector("#github-token");
  const feedback = loginForm.querySelector("#login-status");
  const connect = loginForm.querySelector("button");
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    connect.disabled = true;
    token.disabled = true;
    feedback.textContent = "Đang kiểm tra quyền GitHub…";
    feedback.classList.remove("error");
    try {
      const { GitHubEditor, archiveUrl } = await import("./github.js");
      github ||= new GitHubEditor();
      drawEditor(await github.connect(token.value.trim()));
      document.querySelector("#download").href = archiveUrl;
      githubLogin.hidden = true;
      editing.hidden = false;
      logout.hidden = false;
    } catch (error) {
      github?.disconnect();
      feedback.textContent = error.message;
      feedback.classList.add("error");
    } finally {
      token.value = "";
      token.disabled = false;
      connect.disabled = false;
      if (!githubLogin.hidden) token.focus();
    }
  });
} else {
  editing.hidden = false;
  logout.hidden = false;
  fetch("/api/state")
    .then((response) => {
      if (!response.ok) throw Error("Không đọc được thiệp.");
      return response.json();
    })
    .then(drawEditor)
    .catch((error) => message(error.message, true));
}
