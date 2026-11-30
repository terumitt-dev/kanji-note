/**
 * 幹事ノートの受付窓口 (Google Apps Script)。
 * 幹事のスプレッドシートに紐づけて、ウェブアプリとして公開する。
 *
 * 権限は、紐づいたスプレッドシート 1 つに限定する。
 * @OnlyCurrentDoc
 */

var OWNER_KEY_PROPERTY = 'OWNER_KEY';

var SHEETS = {
  // 列は右端にだけ追加する。前の版で作った行も、そのまま読めるようにするため。
  events: { name: 'events', header: ['id', 'title', 'dates', 'showResponses', 'closed', 'createdAt', 'budget'] },
  responses: {
    name: 'responses',
    header: ['eventId', 'responseId', 'name', 'answers', 'editTokenHash', 'updatedAt'],
  },
};

var LIMITS = { title: 60, name: 20, dateLabel: 40, dates: 20, events: 200, responses: 100, body: 5000 };
var ANSWERS = ['yes', 'maybe', 'no'];
/** 一人当たりの予定金額 (円) の選択肢。画面の src/budget.ts とそろえる。 */
var BUDGETS = [2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000];
var BUDGET_COLUMN = 7;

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
  PropertiesService.getScriptProperties().setProperty(OWNER_KEY_PROPERTY, key);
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

    var data = handler.write
      ? withLock_(function () {
          return handler.run(request);
        })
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
  getEventAsOwner: {
    ownerOnly: true,
    run: function (request) {
      var found = findEvent_(request.eventId);
      return { event: found.event, responses: listResponses_(found.event.id).map(publicResponse_) };
    },
  },
  getEvent: { run: getEvent_ },
  submitResponse: { write: true, run: submitResponse_ },
};

function createEvent_(request) {
  var id = requireId_(request.eventId);
  var title = requireText_(request.title, LIMITS.title);
  var dates = request.dates;
  if (!Array.isArray(dates) || dates.length < 1 || dates.length > LIMITS.dates) fail_('invalid_request');
  dates = dates.map(function (d) {
    return requireText_(d, LIMITS.dateLabel);
  });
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
      mine = publicResponse_(r);
    }
  });
  return {
    event: event,
    mine: mine,
    // 非公開の会では、他の人の回答を返さない。
    responses: event.showResponses ? responses.map(publicResponse_) : null,
  };
}

function submitResponse_(request) {
  var event = findEvent_(request.eventId).event;
  if (event.closed) fail_('closed');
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

  var sheet = sheet_(SHEETS.responses);
  var rows = readRows_(sheet);
  var values = [event.id, responseId, name, JSON.stringify(answers), hash_(editToken), new Date().toISOString()];
  var count = 0;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] !== event.id) continue;
    count++;
    if (rows[i][1] === responseId) {
      if (rows[i][4] !== hash_(editToken)) fail_('forbidden');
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

function writeRow_(sheet, rowNumber, values) {
  sheet.getRange(rowNumber, 1, 1, values.length).setValues([asText_(values)]);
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
      };
    });
}

/** 編集用の鍵のハッシュは、外に返さない。 */
function publicResponse_(r) {
  return { responseId: r.responseId, name: r.name, answers: r.answers };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) fail_('busy');
  try {
    var result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
