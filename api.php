<?php
declare(strict_types=1);

// IDs are the only client input used to select a file.
const BACKGROUND_FILES = [
    'cloud' => 'default-01.png',
    'nap' => 'default-02.png',
    'reading' => 'default-03.png',
    'pinkCloud' => 'default-04.png',
    'pinkNap' => 'default-05.png',
    'pinkReading' => 'default-06.png',
    'grayCloud' => 'default-07.png',
    'grayNap' => 'default-08.png',
    'grayReading' => 'default-09.png',
    'sakura' => 'simple-01.png',
    'paper' => 'simple-02.png',
    'sky' => 'simple-03.png',
    'stars' => 'simple-04.png',
    'lemon' => 'simple-05.png',
    'cafe' => 'simple-06.png',
    'flowers' => 'simple-07.png',
    'sea' => 'simple-08.png',
    'letter' => 'simple-09.png',
    'colorfulChalk' => 'theme-01.png',
    'softChalk' => 'theme-02.png',
    'chalkboard' => 'theme-03.png',
    'japanese' => 'theme-04.png',
    'washiMaple' => 'theme-05.png',
    'washiFlowers' => 'theme-06.png',
    'landscape' => 'theme-07.png',
    'sunsetSea' => 'theme-08.png',
    'sunlitForest' => 'theme-09.png',
];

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
    $allowedOrigins = ['https://card.satoppy.com'];
}
if (!in_array($_SERVER['HTTP_ORIGIN'] ?? '', $allowedOrigins, true)) rejectContent(403);
if (isset($_SERVER['HTTP_SEC_FETCH_SITE']) && $_SERVER['HTTP_SEC_FETCH_SITE'] !== 'same-origin') rejectContent(403);
if (($_SERVER['HTTP_X_ODAI_REQUEST'] ?? '') !== 'content') rejectContent(403);
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) rejectContent(413);
$raw = file_get_contents('php://input', false, null, 0, 4097);
if (strlen($raw) > 4096) rejectContent(413);
try { $data = json_decode($raw, true, 4, JSON_THROW_ON_ERROR); }
catch (JsonException $error) { rejectContent(422); }
$privateDirectory = getenv('ODAI_PRIVATE_DIR') ?: (PHP_SAPI === 'cli-server'
    ? __DIR__ . '/private'
    : dirname(__DIR__, 2) . '/card-private');
if (is_array($data) && ($data['type'] ?? null) === 'topic') {
    if (array_keys($data) !== ['type','mode','used'] || !is_string($data['mode']) || !is_array($data['used'])) rejectContent(422);
    $presetFile = $privateDirectory . '/topic-presets.php';
    if (!is_readable($presetFile)) rejectContent(503);
    require $presetFile;
    try { $selected = pickPrivateTopic($data['mode'], $data['used']); }
    catch (InvalidArgumentException $error) { rejectContent(422); }
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('Cross-Origin-Resource-Policy: same-origin');
    echo json_encode($selected, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}
if (!is_array($data) || array_keys($data) !== ['kind'] || !is_string($data['kind'])) rejectContent(422);
if (!isset(BACKGROUND_FILES[$data['kind']])) rejectContent(404);

// Local and hosted originals share one private folder with the preset definition.
$file = $privateDirectory . '/' . BACKGROUND_FILES[$data['kind']];
if (!is_file($file) || !is_readable($file)) rejectContent(503);
header('Content-Type: image/png');
header('Content-Length: ' . filesize($file));
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
header('Cross-Origin-Resource-Policy: same-origin');
readfile($file);
