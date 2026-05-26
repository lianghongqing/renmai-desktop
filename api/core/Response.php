<?php
class Response {
    public static function json($data, $code = 200, $message = 'success') {
        http_response_code($code >= 400 ? $code : 200);
        echo json_encode([
            'code'    => $code,
            'message' => $message,
            'data'    => $data,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    public static function success($data = null, $message = 'success') {
        self::json($data, 0, $message);
    }

    public static function error($message = 'error', $code = 400) {
        http_response_code($code);
        echo json_encode([
            'code'    => $code,
            'message' => $message,
            'data'    => null,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
}
