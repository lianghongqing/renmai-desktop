<?php
class JWT {
    private static $secret = 'rm_network_secret_2026';
    private static $expire = 86400 * 7; // 7天

    public static function encode($payload) {
        $header  = self::base64url(json_encode(['typ' => 'JWT', 'alg' => 'HS256']));
        $payload['iat'] = time();
        $payload['exp'] = time() + self::$expire;
        $pay    = self::base64url(json_encode($payload));
        $sig    = self::base64url(hash_hmac('sha256', "$header.$pay", self::$secret, true));
        return "$header.$pay.$sig";
    }

    public static function decode($token) {
        $parts = explode('.', $token);
        if (count($parts) !== 3) return false;
        [$header, $payload, $sig] = $parts;
        $expected = self::base64url(hash_hmac('sha256', "$header.$payload", self::$secret, true));
        if (!hash_equals($expected, $sig)) return false;
        $data = json_decode(self::base64urlDecode($payload), true);
        if (!$data || $data['exp'] < time()) return false;
        return $data;
    }

    private static function base64url($data) {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private static function base64urlDecode($data) {
        return base64_decode(strtr($data, '-_', '+/') . str_repeat('=', (4 - strlen($data) % 4) % 4));
    }
}
