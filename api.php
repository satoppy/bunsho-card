<?php
declare(strict_types=1);

function rejectContent(int $status): never {
    http_response_code($status);
    header('Cache-Control: no-store');
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo '{"error":"Content unavailable"}';
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') { header('Allow: POST'); rejectContent(405); }
// A small barrier to hotlinking from browsers. This is not user authentication.
if (PHP_SAPI === 'cli-server') {
    $port = $_SERVER['SERVER_PORT'];
    $allowedOrigins = ["http://127.0.0.1:$port", "http://localhost:$port"];
} else {
    $allowedOrigins = ['https://bunshocard.satoppy.com'];
}
if (!in_array($_SERVER['HTTP_ORIGIN'] ?? '', $allowedOrigins, true)) rejectContent(403);
if (isset($_SERVER['HTTP_SEC_FETCH_SITE']) && $_SERVER['HTTP_SEC_FETCH_SITE'] !== 'same-origin') rejectContent(403);
if (($_SERVER['HTTP_X_ODAI_REQUEST'] ?? '') !== 'content') rejectContent(403);
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) rejectContent(413);
$raw = file_get_contents('php://input', false, null, 0, 4097);
if (strlen($raw) > 4096) rejectContent(413);
try { $data = json_decode($raw, true, 4, JSON_THROW_ON_ERROR); }
catch (JsonException $error) { rejectContent(422); }
if (!is_array($data) || array_keys($data) !== ['type', 'mode', 'used'] ||
    $data['type'] !== 'topic' || !is_string($data['mode']) || !is_array($data['used'])) {
    rejectContent(422);
}

$presetFile = __DIR__ . '/includes/topic-presets.php';
if (!is_readable($presetFile)) rejectContent(503);
require $presetFile;

try { $selected = pickPrivateTopic($data['mode'], $data['used']); }
catch (InvalidArgumentException $error) { rejectContent(422); }

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Cross-Origin-Resource-Policy: same-origin');
echo json_encode($selected, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
