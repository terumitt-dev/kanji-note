/**
 * 幹事ノートの受付窓口 (Google Apps Script)。
 * 幹事のスプレッドシートに紐づけて、ウェブアプリとして公開する。
 *
 * 権限は、紐づいたスプレッドシート 1 つに限定する。
 * @OnlyCurrentDoc
 */

var OWNER_KEY_PROPERTY = 'OWNER_KEY';
/** 別の端末につなぐための、使い捨ての合言葉 (QR コードに入れるもの)。値は {合言葉のハッシュ: 記録}。 */
var CONNECT_CODES_PROPERTY = 'CONNECT_CODES';
/** 合言葉が使える時間 (ミリ秒) と、同時に有効にしておく数の上限。 */
var CONNECT_CODE_LIFETIME = 10 * 60 * 1000;
var CONNECT_CODE_MAX = 5;

var SHEETS = {
  // 列は右端にだけ追加する。前の版で作った行も、そのまま読めるようにするため。
  events: { name: 'events', header: ['id', 'title', 'dates', 'showResponses', 'closed', 'createdAt', 'budget'] },
  responses: {
    name: 'responses',
    header: ['eventId', 'responseId', 'name', 'answers', 'editTokenHash', 'updatedAt', 'altDates', 'foods'],
  },
};

var LIMITS = {
  title: 60,
  name: 20,
  dateLabel: 40,
  dates: 20,
  altDates: 5,
  foodText: 100,
  events: 200,
  responses: 100,
  body: 5000,
};
var ANSWERS = ['yes', 'maybe', 'no'];
/** 一人当たりの予定金額 (円) の選択肢。画面の src/budget.ts とそろえる。 */
var BUDGETS = [2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000];
var BUDGET_COLUMN = 7;
/** × を付けた人が選んだ「都合の良い日」の列 (responses シート)。 */
var ALT_DATES_COLUMN = 7;
/** 食事のこと (アレルギー・苦手な食べ物・食べたいもの) の列 (responses シート)。 */
var FOODS_COLUMN = 8;
/** アレルギーの選択肢。消費者庁が表示を義務づけている 8 品目。画面の src/foods.ts とそろえる。 */
var ALLERGENS = ['えび', 'かに', 'くるみ', '小麦', 'そば', '卵', '乳', '落花生'];

// ---- スプレッドシートのメニュー ----

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('幹事ノート')
    .addItem('幹事の鍵を表示', 'showOwnerKey')
    .addItem('幹事の鍵を作り直す', 'resetOwnerKey')
    .addToUi();
}

function showOwnerKey() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty(OWNER_KEY_PROPERTY);
  if (!key) {
    key = generateKey_();
    props.setProperty(OWNER_KEY_PROPERTY, key);
  }
  showKeyDialog_(key);
}

function resetOwnerKey() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert('鍵を作り直すと、今の鍵は使えなくなります。続けますか？', ui.ButtonSet.OK_CANCEL);
  if (answer !== ui.Button.OK) return;
  var key = generateKey_();
  var props = PropertiesService.getScriptProperties();
  props.setProperty(OWNER_KEY_PROPERTY, key);
  // 古い鍵の持ち主が出した合言葉も、使えなくする。
  props.deleteProperty(CONNECT_CODES_PROPERTY);
  showKeyDialog_(key);
}

function showKeyDialog_(key) {
  // key は 16 進数だけなので、そのまま HTML に埋め込める。
  var html =
    '<p>この鍵は他の人に教えないでください。アプリの幹事の画面に貼り付けます。</p>' +
    '<textarea id="key" readonly rows="3" style="width:100%" onclick="this.select()">' +
    key +
    '</textarea>' +
    '<button type="button" onclick="copyKey()">コピー</button> <span id="status" role="status"></span>' +
    '<script>function copyKey(){document.getElementById("key").select();' +
    'var ok=false;try{ok=document.execCommand("copy")}catch(e){}' +
    'document.getElementById("status").textContent=' +
    'ok?"コピーしました":"コピーできませんでした。選択された文字をコピーしてください"}</script>';
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setWidth(420).setHeight(200),
    '幹事の鍵',
  );
}

function generateKey_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

// ---- ウェブアプリ ----

function doGet() {
  return json_({ ok: true, data: { app: 'kanji-note' } });
}

/**
 * すべての操作を POST で受ける。鍵を URL に載せないため。
 * ブラウザの事前確認 (preflight) は処理できないので、本文は text/plain の JSON。
 */
function doPost(e) {
  try {
    var text = (e && e.postData && e.postData.contents) || '';
    if (text.length > LIMITS.body) fail_('invalid_request');
    var request;
    try {
      request = JSON.parse(text);
    } catch (err) {
      fail_('invalid_request');
    }
    if (!request || typeof request !== 'object') fail_('invalid_request');

    var handler = ACTIONS[request.action];
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, request.action)) fail_('invalid_request');
    if (handler.ownerOnly) requireOwner_(request.ownerKey);

    // 読むだけの操作もロックの中で行う。会の変更の途中 (候補日は新しく、回答は古い並び) を返さないため。
    var data =
      handler.write || handler.read
        ? withLock_(function () {
            return handler.run(request);
          }, handler.write === true)
        : handler.run(request);
    return json_({ ok: true, data: data });
  } catch (err) {
    if (err && err.appCode) return json_({ ok: false, error: err.appCode });
    console.error(err);
    return json_({ ok: false, error: 'server_error' });
  }
}

var ACTIONS = {
  verifyOwner: {
    ownerOnly: true,
    run: function () {
      return {};
    },
  },
  createEvent: { ownerOnly: true, write: true, run: createEvent_ },
  setClosed: { ownerOnly: true, write: true, run: setClosed_ },
  setBudget: { ownerOnly: true, write: true, run: setBudget_ },
  deleteResponse: { ownerOnly: true, write: true, run: deleteResponse_ },
  listEvents: { ownerOnly: true, read: true, run: listEvents_ },
  updateEvent: { ownerOnly: true, write: true, run: updateEvent_ },
  deleteEvent: { ownerOnly: true, write: true, run: deleteEvent_ },
  getEventAsOwner: {
    ownerOnly: true,
    read: true,
    run: function (request) {
      var found = findEvent_(request.eventId);
      return { event: found.event, responses: listResponses_(found.event.id).map(ownerResponse_) };
    },
  },
  getEvent: { read: true, run: getEvent_ },
  submitResponse: { write: true, run: submitResponse_ },
  // 合言葉の読み書きは、同時に使われても 1 回しか使えないように、ロックの中で行う。
  // シートは変えないので、書き込みの確定 (flush) は要らない。
  createConnectCode: { ownerOnly: true, read: true, run: createConnectCode_ },
  redeemConnectCode: { read: true, run: redeemConnectCode_ },
  connectCodeStatus: { ownerOnly: true, read: true, run: connectCodeStatus_ },
};

function createEvent_(request) {
  var id = requireId_(request.eventId);
  var title = requireText_(request.title, LIMITS.title);
  var dates = requireDates_(request.dates);
  var budget = requireBudget_(request.budget);

  var sheet = sheet_(SHEETS.events);
  var rows = readRows_(sheet);
  // 同じ ID の再送は、作成済みとして扱う (通信の再試行で会が増えないように)。
  var exists = rows.some(function (row) {
    return row[0] === id;
  });
  if (!exists) {
    if (rows.length >= LIMITS.events) fail_('limit_reached');
    ensureBudgetHeader_(sheet);
    appendRow_(sheet, [
      id,
      title,
      JSON.stringify(dates),
      String(request.showResponses === true),
      'false',
      new Date().toISOString(),
      budget,
    ]);
  }
  return { eventId: id };
}

function setClosed_(request) {
  var found = findEvent_(request.eventId);
  writeCell_(found.sheet, found.rowNumber, 5, String(request.closed === true));
  return {};
}

function setBudget_(request) {
  // 未定に戻すときは null を送る。項目の書き忘れで消えないように、省略は認めない。
  if (request.budget === undefined) fail_('invalid_request');
  var budget = requireBudget_(request.budget);
  var found = findEvent_(request.eventId);
  ensureBudgetHeader_(found.sheet);
  writeCell_(found.sheet, found.rowNumber, BUDGET_COLUMN, budget);
  return {};
}

/** 幹事が作った会の一覧。新しい順。どの端末からでも同じ一覧を出すため、シートから読む。 */
function listEvents_() {
  var rows = readRows_(sheet_(SHEETS.events));
  var events = [];
  for (var i = rows.length - 1; i >= 0; i--) {
    events.push({ id: String(rows[i][0]), title: String(rows[i][1]), closed: String(rows[i][4]) === 'true' });
  }
  return { events: events };
}

/**
 * 会の名前と候補日を変える。
 * 回答は候補日の文字で対応させる。残った日の回答はそのまま、外した日の回答は消し、
 * 足した日は未回答 ('') にする。会の ID は変えないので、配った招待状の URL はそのまま使える。
 */
function updateEvent_(request) {
  var title = requireText_(request.title, LIMITS.title);
  var dates = requireDates_(request.dates);
  var found = findEvent_(request.eventId);
  var oldDates = found.event.dates;
  // 画面を開いたあとに、別の端末で候補日が変わっていたら拒否する。古い画面で上書きして、
  // 別の端末で足した日やその回答を消さないため。
  if (JSON.stringify(request.previousDates) !== JSON.stringify(oldDates)) fail_('dates_changed');

  // 回答の列はまとめて 1 回で書き、会の行 (名前と候補日) も 1 回で書く。
  // 書き込みの回数を減らし、途中で止まったときに候補日と回答の並びがずれる時間を短くする。
  var sheet = sheet_(SHEETS.responses);
  var rows = readRows_(sheet);
  var changed = false;
  var column = rows.map(function (row) {
    if (row[0] !== found.event.id) return String(row[3]);
    changed = true;
    var oldAnswers = JSON.parse(row[3]);
    return JSON.stringify(
      dates.map(function (date) {
        var index = oldDates.indexOf(date);
        return index === -1 ? '' : oldAnswers[index] || '';
      }),
    );
  });
  if (changed) writeColumn_(sheet, 2, 4, column);
  writeRow_(found.sheet, found.rowNumber, [title, JSON.stringify(dates)], 2);
  return {};
}

/** 会と、その会の回答をすべて消す。 */
function deleteEvent_(request) {
  var found = findEvent_(request.eventId);
  var sheet = sheet_(SHEETS.responses);
  var rows = readRows_(sheet);
  // 下の行から消す。上から消すと、残りの行の番号がずれるため。
  for (var i = rows.length - 1; i >= 0; i--) {
    if (rows[i][0] === found.event.id) sheet.deleteRow(i + 2);
  }
  found.sheet.deleteRow(found.rowNumber);
  return {};
}

function deleteResponse_(request) {
  var eventId = requireId_(request.eventId);
  var responseId = requireId_(request.responseId);
  var sheet = sheet_(SHEETS.responses);
  var rows = readRows_(sheet);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] === eventId && rows[i][1] === responseId) {
      sheet.deleteRow(i + 2);
      return {};
    }
  }
  fail_('not_found');
}

function getEvent_(request) {
  var event = findEvent_(request.eventId).event;
  var responses = listResponses_(event.id);
  var mine = null;
  responses.forEach(function (r) {
    if (r.responseId === request.responseId && isTokenOf_(r, request.editToken)) {
      // 本人には、自分が送った食事のことも返す (書き直す画面に出すため)。ほかの人の分は返さない。
      mine = ownerResponse_(r);
    }
  });
  return {
    event: event,
    mine: mine,
    // 非公開の会では、他の人の回答を返さない。
    responses: event.showResponses ? responses.map(publicResponse_) : null,
    // 画面が、都合の良い日を送れる版かどうかを見分けるための印。前の版は返さない。
    acceptsAltDates: true,
    // 食事のことを送れる版かどうかの印。前の版は返さない。
    acceptsFoods: true,
  };
}

function submitResponse_(request) {
  var event = findEvent_(request.eventId).event;
  if (event.closed) fail_('closed');
  // 投票の画面を開いている間に、幹事が候補日を変えた場合。古い候補日のまま回答を保存しない。
  // 前の版の画面は dates を送らないので、そのときは数の確認だけにする。
  if (request.dates !== undefined && JSON.stringify(request.dates) !== JSON.stringify(event.dates)) {
    fail_('dates_changed');
  }
  var responseId = requireId_(request.responseId);
  var editToken = requireId_(request.editToken);
  var name = requireText_(request.name, LIMITS.name);
  var answers = request.answers;
  var validAnswers =
    Array.isArray(answers) &&
    answers.length === event.dates.length &&
    answers.every(function (a) {
      return ANSWERS.indexOf(a) !== -1;
    });
  if (!validAnswers) fail_('invalid_request');
  var altDates = requireAltDates_(request.altDates, answers);
  var foods = requireFoods_(request.foods);

  var sheet = sheet_(SHEETS.responses);
  var rows = readRows_(sheet);
  var values = [
    event.id,
    responseId,
    name,
    JSON.stringify(answers),
    hash_(editToken),
    new Date().toISOString(),
    JSON.stringify(altDates),
    foods ? JSON.stringify(foods) : '',
  ];
  ensureAltDatesHeader_(sheet);
  ensureFoodsHeader_(sheet);
  var count = 0;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] !== event.id) continue;
    count++;
    if (rows[i][1] === responseId) {
      if (rows[i][4] !== hash_(editToken)) fail_('forbidden');
      // 食事のことを送らない前の版の画面から書き直されたときは、保存してある内容を消さない。
      // 今の画面は、何も答えていなくても foods を送る。
      if (request.foods === undefined) {
        var kept = rows[i][FOODS_COLUMN - 1];
        values[FOODS_COLUMN - 1] = kept === undefined || kept === null ? '' : kept;
      }
      writeRow_(sheet, i + 2, values);
      return {};
    }
  }
  if (count >= LIMITS.responses) fail_('limit_reached');
  appendRow_(sheet, values);
  return {};
}

// ---- 認可・検証 ----

function requireOwner_(ownerKey) {
  var expected = PropertiesService.getScriptProperties().getProperty(OWNER_KEY_PROPERTY);
  // 鍵が未作成の間は、幹事の操作をすべて拒否する。
  if (!expected || typeof ownerKey !== 'string' || hash_(ownerKey) !== hash_(expected)) {
    fail_('forbidden');
  }
}

// ---- 別の端末につなぐ ----

/**
 * 鍵そのものを QR コードに入れないための、使い捨ての合言葉を作る。
 * 合言葉は 10 分だけ、1 回だけ使える。ブラウザの履歴や画面の写真に残っても、あとからは使えない。
 */
function createConnectCode_(request) {
  var now = Date.now();
  var codes = activeConnectCodes_(now);
  var hashes = Object.keys(codes).sort(function (a, b) {
    return codes[a].expiresAt - codes[b].expiresAt;
  });
  // 上限を超えたら、古いものから捨てる。
  while (hashes.length >= CONNECT_CODE_MAX) delete codes[hashes.shift()];
  var code = generateKey_();
  var expiresAt = now + CONNECT_CODE_LIFETIME;
  // 作ったときの鍵も覚えておき、鍵を作り直したあとは使えないようにする。
  codes[hash_(code)] = { expiresAt: expiresAt, ownerKeyHash: hash_(request.ownerKey) };
  saveConnectCodes_(codes);
  return { code: code, expiresAt: expiresAt };
}

/**
 * 合言葉と引き換えに、幹事の鍵を返す。使った合言葉は、使ったと印をつけて期限まで残す
 * (パソコンの画面が「つながった」と分かるように。印があれば、もう一度は使えない)。
 */
function redeemConnectCode_(request) {
  if (typeof request.code !== 'string' || !/^[0-9a-f]{64}$/.test(request.code)) fail_('invalid_code');
  var now = Date.now();
  var codes = activeConnectCodes_(now);
  var codeHash = hash_(request.code);
  var record = Object.prototype.hasOwnProperty.call(codes, codeHash) ? codes[codeHash] : null;
  var usable = record && !record.usedAt;
  if (usable) {
    record.usedAt = now;
    saveConnectCodes_(codes);
  }
  var key = PropertiesService.getScriptProperties().getProperty(OWNER_KEY_PROPERTY);
  if (!usable || !key || record.ownerKeyHash !== hash_(key)) fail_('invalid_code');
  return { ownerKey: key };
}

/**
 * 出した合言葉が、もう使われたかを返す (幹事だけ)。
 * waiting: まだ使われていない / used: 使われた / gone: 期限切れ、上限で消えた、鍵の作り直しなどで使えない
 */
function connectCodeStatus_(request) {
  if (typeof request.code !== 'string' || !/^[0-9a-f]{64}$/.test(request.code)) fail_('invalid_request');
  var codes = activeConnectCodes_(Date.now());
  var codeHash = hash_(request.code);
  var record = Object.prototype.hasOwnProperty.call(codes, codeHash) ? codes[codeHash] : null;
  if (!record) return { status: 'gone' };
  return { status: record.usedAt ? 'used' : 'waiting' };
}

/** 期限の切れていない合言葉。壊れた値は、空として扱う。 */
function activeConnectCodes_(now) {
  var codes;
  try {
    codes = JSON.parse(PropertiesService.getScriptProperties().getProperty(CONNECT_CODES_PROPERTY) || '{}');
  } catch (err) {
    codes = {};
  }
  if (!codes || typeof codes !== 'object' || Array.isArray(codes)) codes = {};
  var active = {};
  Object.keys(codes).forEach(function (h) {
    var r = codes[h];
    if (r && typeof r.expiresAt === 'number' && r.expiresAt > now && typeof r.ownerKeyHash === 'string') active[h] = r;
  });
  return active;
}

function saveConnectCodes_(codes) {
  var props = PropertiesService.getScriptProperties();
  if (Object.keys(codes).length === 0) props.deleteProperty(CONNECT_CODES_PROPERTY);
  else props.setProperty(CONNECT_CODES_PROPERTY, JSON.stringify(codes));
}

function isTokenOf_(response, editToken) {
  return typeof editToken === 'string' && hash_(editToken) === response.editTokenHash;
}

function requireId_(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{32}$/.test(value)) fail_('invalid_request');
  return value;
}

function requireText_(value, maxLength) {
  if (typeof value !== 'string') fail_('invalid_request');
  var text = value.trim();
  if (!text || text.length > maxLength) fail_('invalid_request');
  // 書き出した CSV を表計算ソフトで開いたとき、数式にならないようにする。
  if (/^[=+\-@]/.test(text) || /[\u0000-\u001f\u007f]/.test(text)) fail_('invalid_text');
  return text;
}

/** 候補日の一覧。同じ文字の候補日が 2 つあると、回答を対応させられないので拒否する。 */
function requireDates_(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > LIMITS.dates) fail_('invalid_request');
  var dates = value.map(function (d) {
    return requireText_(d, LIMITS.dateLabel);
  });
  var duplicated = dates.some(function (d, i) {
    return dates.indexOf(d) !== i;
  });
  if (duplicated) fail_('invalid_request');
  return dates;
}

/**
 * × を付けた人が選んだ「都合の良い日」。{ date: '2026-12-20', time: '19:00' } の配列。time の '' は指定なし。
 * 前の版の画面は送らないので、省略は空にする。× が 1 つもない回答では、送られても保存しない。
 */
function requireAltDates_(value, answers) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > LIMITS.altDates) fail_('invalid_request');
  var altDates = value.map(function (a) {
    if (!isAltDate_(a)) fail_('invalid_request');
    return { date: a.date, time: a.time };
  });
  var keys = altDates.map(function (a) {
    return a.date + ' ' + a.time;
  });
  var duplicated = keys.some(function (k, i) {
    return keys.indexOf(k) !== i;
  });
  if (duplicated) fail_('invalid_request');
  return answers.indexOf('no') === -1 ? [] : altDates;
}

function isAltDate_(a) {
  return (
    !!a &&
    typeof a === 'object' &&
    typeof a.date === 'string' &&
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(a.date) &&
    typeof a.time === 'string' &&
    /^(([01]\d|2[0-3]):[0-5]\d)?$/.test(a.time)
  );
}

/**
 * 食事のこと。{ allergies: ['えび'] | [] | null, dislikes: '', wants: '' }。
 * allergies の null は「答えていない」、[] は「特になし」。何も答えていなければ null (保存しない)。
 * 前の版の画面は送らないので、省略は null にする。
 */
function requireFoods_(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) fail_('invalid_request');
  var allergies = value.allergies;
  if (allergies !== null) {
    var valid =
      Array.isArray(allergies) &&
      allergies.length <= ALLERGENS.length &&
      allergies.every(function (a, i) {
        return ALLERGENS.indexOf(a) !== -1 && allergies.indexOf(a) === i;
      });
    if (!valid) fail_('invalid_request');
  }
  var dislikes = requireFoodText_(value.dislikes);
  var wants = requireFoodText_(value.wants);
  if (allergies === null && !dislikes && !wants) return null;
  return { allergies: allergies, dislikes: dislikes, wants: wants };
}

/** 自由に書く文。空でもよい。改行などの制御文字は受け付けない (1 行の入力欄から送られる)。 */
function requireFoodText_(value) {
  if (typeof value !== 'string') fail_('invalid_request');
  var text = value.trim();
  // セルには JSON ({ で始まる) として入るので、数式にはならない。
  if (text.length > LIMITS.foodText || /[\u0000-\u001f\u007f]/.test(text)) fail_('invalid_request');
  return text;
}

/** 保存する値を返す。未定は ''。 */
function requireBudget_(value) {
  if (value === undefined || value === null) return '';
  if (BUDGETS.indexOf(value) === -1) fail_('invalid_request');
  return String(value);
}

function hash_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (b) {
      return ('0' + (b & 0xff).toString(16)).slice(-2);
    })
    .join('');
}

function fail_(code) {
  var error = new Error(code);
  error.appCode = code;
  throw error;
}

// ---- シート ----

function sheet_(spec) {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(spec.name);
  if (!sheet) {
    sheet = book.insertSheet(spec.name);
    appendRow_(sheet, spec.header);
  }
  return sheet;
}

/** 前の版で作ったシートには金額の見出しがないので、書き足す。 */
function ensureBudgetHeader_(sheet) {
  writeCell_(sheet, 1, BUDGET_COLUMN, 'budget');
}

/** 前の版で作ったシートには「都合の良い日」の見出しがないので、書き足す。 */
function ensureAltDatesHeader_(sheet) {
  writeCell_(sheet, 1, ALT_DATES_COLUMN, 'altDates');
}

/** 前の版で作ったシートには「食事のこと」の見出しがないので、書き足す。 */
function ensureFoodsHeader_(sheet) {
  writeCell_(sheet, 1, FOODS_COLUMN, 'foods');
}

/** 見出し行を除いた全行を返す。 */
function readRows_(sheet) {
  return sheet.getDataRange().getValues().slice(1);
}

/** 先頭の ' により、値は常に文字列として保存される (数式や日付に変換されない)。 */
function asText_(values) {
  return values.map(function (v) {
    return "'" + v;
  });
}

function appendRow_(sheet, values) {
  sheet.appendRow(asText_(values));
}

/** firstColumn を省くと、1 列目から書く。 */
function writeRow_(sheet, rowNumber, values, firstColumn) {
  sheet.getRange(rowNumber, firstColumn || 1, 1, values.length).setValues([asText_(values)]);
}

/** 1 つの列の、firstRow 行目から下を、まとめて書く。 */
function writeColumn_(sheet, firstRow, columnNumber, values) {
  sheet.getRange(firstRow, columnNumber, values.length, 1).setValues(
    asText_(values).map(function (v) {
      return [v];
    }),
  );
}

function writeCell_(sheet, rowNumber, columnNumber, value) {
  sheet.getRange(rowNumber, columnNumber, 1, 1).setValues([asText_([value])]);
}

function findEvent_(eventId) {
  var id = requireId_(eventId);
  var sheet = sheet_(SHEETS.events);
  var rows = readRows_(sheet);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] === id) {
      return {
        sheet: sheet,
        rowNumber: i + 2,
        event: {
          id: id,
          title: String(rows[i][1]),
          dates: JSON.parse(rows[i][2]),
          showResponses: String(rows[i][3]) === 'true',
          closed: String(rows[i][4]) === 'true',
          budget: readBudget_(rows[i][BUDGET_COLUMN - 1]),
        },
      };
    }
  }
  fail_('not_found');
}

/** 空欄や、手で書き換えられた値は、未定 (null) にする。 */
function readBudget_(cell) {
  var value = Number(cell);
  return BUDGETS.indexOf(value) === -1 ? null : value;
}

function listResponses_(eventId) {
  return readRows_(sheet_(SHEETS.responses))
    .filter(function (row) {
      return row[0] === eventId;
    })
    .map(function (row) {
      return {
        responseId: String(row[1]),
        name: String(row[2]),
        answers: JSON.parse(row[3]),
        editTokenHash: String(row[4]),
        altDates: readAltDates_(row[ALT_DATES_COLUMN - 1]),
        foods: readFoods_(row[FOODS_COLUMN - 1]),
      };
    });
}

/** 前の版で保存した行 (空欄) や、手で書き換えられて読めない値は、空にする。 */
function readAltDates_(cell) {
  try {
    var value = JSON.parse(String(cell === undefined || cell === null ? '' : cell) || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(isAltDate_).map(function (a) {
      return { date: a.date, time: a.time };
    });
  } catch (err) {
    return [];
  }
}

/** 前の版で保存した行 (空欄) や、手で書き換えられて読めない値は、null (答えていない) にする。 */
function readFoods_(cell) {
  try {
    var text = String(cell === undefined || cell === null ? '' : cell);
    if (!text) return null;
    var value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    var allergies = Array.isArray(value.allergies)
      ? value.allergies.filter(function (a, i, all) {
          return ALLERGENS.indexOf(a) !== -1 && all.indexOf(a) === i;
        })
      : null;
    var dislikes = typeof value.dislikes === 'string' ? value.dislikes.slice(0, LIMITS.foodText) : '';
    var wants = typeof value.wants === 'string' ? value.wants.slice(0, LIMITS.foodText) : '';
    return { allergies: allergies, dislikes: dislikes, wants: wants };
  } catch (err) {
    return null;
  }
}

/** 編集用の鍵のハッシュは、外に返さない。食事のこと (アレルギーなど) も、ほかの参加者には返さない。 */
function publicResponse_(r) {
  return { responseId: r.responseId, name: r.name, answers: r.answers, altDates: r.altDates };
}

/** 会を作った人と、回答した本人だけに返す。食事のことを含む。 */
function ownerResponse_(r) {
  var response = publicResponse_(r);
  response.foods = r.foods;
  return response;
}

function withLock_(fn, flush) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) fail_('busy');
  try {
    var result = fn();
    if (flush) SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
