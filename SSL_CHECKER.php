<?php
$uri = $_SERVER['REQUEST_URI']; // example: /api.php?action=ssl_check

parse_str(parse_url($uri, PHP_URL_QUERY) ?? '', $query);

if (($query['action'] ?? '') !== 'ssl_check') {
    return;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    die('Method Not Allowed');
}

if (empty($_SERVER['HTTPS']) || $_SERVER['HTTPS'] !== 'on') {
    http_response_code(403);
    die('HTTPS Required');
}

$maxBytes = 500  * 1024; // 500  KB
if (!isset($_SERVER['CONTENT_LENGTH']) || $_SERVER['CONTENT_LENGTH'] > $maxBytes) {
    http_response_code(413);
    die('Payload too large');
}

$rawBody = file_get_contents('php://input');
$input = json_decode($rawBody, true);
if (empty($input['payload']) || empty($input['sig'])) {
    http_response_code(400);
    die('Invalid request');
}

$cacheKey = 'ssl_check/' . sha1($rawBody);

if ($cached = $modx->cacheManager->get($cacheKey)) {
    die($cached);
}

$payloadRawJson = base64_decode($input['payload']);

$storedApiKey = $modx->getOption('ssl_checker_api_key', false);

$calcSig = base64_encode(hash_hmac('sha256', $payloadRawJson, $storedApiKey, true));
if (!hash_equals($calcSig, $input['sig'])) {
    http_response_code(403);
    die('Signature mismatch');
}

$data = json_decode($payloadRawJson, true);
if (!$data || empty($data['api_key']) || empty($data['urlPaths']) || empty($data['timestamp'])) {
    http_response_code(400);
    die('Invalid payload');
}

if (abs(time()*1000 - intval($data['timestamp'])) > 30000) {
    http_response_code(408);
    die('Request timed out');
}


$sites = $data['urlPaths'];
$checkedSites = [];

foreach ($sites as $hostname) {
    try {
        $context = stream_context_create([
            'ssl' => [
                'verify_peer' => true,
                'capture_peer_cert' => true,
            ],
        ]);
        $client = @stream_socket_client(
            "ssl://" . parse_url($hostname, PHP_URL_HOST) . ":443",
            $errno,
            $errstr,
            10,
            STREAM_CLIENT_CONNECT,
            $context
        );
        if (!$client) throw new Exception("SSL connect failed");

        $params = stream_context_get_params($client);
        $cert = $params['options']['ssl']['peer_certificate'];
        $cert_info = openssl_x509_parse($cert);
        $checkedSites[] = date('Y-m-d', $cert_info['validTo_time_t']);
    } catch (Exception $e) {
        $checkedSites[] = 'Failed to verify';
    }
}

$result = implode(",", $checkedSites);

$modx->cacheManager->set($cacheKey, $result, 60);

die($result);
