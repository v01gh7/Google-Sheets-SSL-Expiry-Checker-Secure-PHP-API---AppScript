function getIndexByColumn(letter) {
  var column = 0;
  for (var i = 0; i < letter.length; i++) {
    column += (letter.charCodeAt(i) - 64) * Math.pow(26, letter.length - i - 1);
  }
  return column;
}

function extractDomainName(url) {
  var strippedUrl = url.replace(/^https?:\/\//i, '');
  return strippedUrl.split('/')[0].split(':')[0];
}

function encryptData(data, apiKey) {
  var payload = JSON.stringify(data);
  var signature = Utilities.computeHmacSha256Signature(payload, apiKey);
  return {
    payload: Utilities.base64Encode(payload),
    sig: Utilities.base64Encode(signature)
  };
}

function getSSLExpiry(requestPath, apiKey, domainsToCheck) {
  var requestUrl = `${requestPath}?action=ssl_check`;
  var encrypted = encryptData({
    api_key: apiKey,
    urlPaths: domainsToCheck,
    timestamp: Date.now()
  }, apiKey);

  var options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(encrypted),
    muteHttpExceptions: true
  };

  var response = UrlFetchApp.fetch(requestUrl, options);
  return response.getContentText();
}

function mainLoop() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();

  var requestPath = Browser.inputBox("Enter Request Path:");
  if (!requestPath) {
    Browser.msgBox("Request Path is required.");
    return;
  }

  var apiKey = Browser.inputBox("Enter API Key:");
  if (!apiKey) {
    Browser.msgBox("API Key is required.");
    return;
  }

  var startingRow = getIndexByColumn(Browser.inputBox("Enter Domains ROW:").toUpperCase());
  var updateRowIndex = getIndexByColumn(Browser.inputBox("Enter Updating ROW:").toUpperCase());
  var lastRow = sheet.getLastRow();
  var domainsToCheck = [];

  for (var i = 2; i <= lastRow; i++) {
    var cellValue = sheet.getRange(i, startingRow).getValue();
    if (cellValue) {
      domainsToCheck.push(`https://${extractDomainName(cellValue)}`);
    }
  }

  var sslBulkChcked = getSSLExpiry(requestPath,apiKey, domainsToCheck).split(',');
  for (var i = 0; i < sslBulkChcked.length; i++) {
    var dateCell = sheet.getRange(i + 2, updateRowIndex);
    try {
      var dateObject = new Date(sslBulkChcked[i]);
      var daysDiff = (dateObject - new Date()) / (1000 * 60 * 60 * 24);
      dateCell.setBackground(daysDiff < 15 ? 'red' : 'green');
    } catch (e) {
      dateCell.setBackground('red');
    }
    dateCell.setValue(sslBulkChcked[i]);
  }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu("⚙️ GM SCRIPTS")
    .addItem("SSL CHECKER", "mainLoop")
    .addToUi();
}
