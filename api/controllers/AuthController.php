<?php
require_once __DIR__ . '/../core/DB.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../core/JWT.php';

class AuthController {
    public function login() {
        $body = json_decode(file_get_contents('php://input'), true);
        $username = trim($body['username'] ?? '');
        $password = trim($body['password'] ?? '');

        if (!$username || !$password) {
            Response::error('用户名或密码不能为空');
        }

        $db = DB::getInstance();
        $admin = $db->queryOne('SELECT * FROM admins WHERE username = ? AND status = 1', [$username]);

        if (!$admin) {
            Response::error('用户名或密码错误', 401);
        }

        if (!password_verify($password, $admin['password'])) {
            Response::error('用户名或密码错误', 401);
        }

        // 更新登录时间
        $ip = $_SERVER['REMOTE_ADDR'] ?? '';
        $db->execute('UPDATE admins SET last_login_at = ?, last_login_ip = ? WHERE id = ?', [time(), $ip, $admin['id']]);

        $token = JWT::encode(['uid' => $admin['id'], 'username' => $admin['username']]);

        Response::success([
            'token'    => $token,
            'username' => $admin['username'],
            'nickname' => $admin['nickname'],
        ], '登录成功');
    }

    public function info() {
        $token = self::getToken();
        $payload = JWT::decode($token);
        if (!$payload) Response::error('未授权', 401);

        $db = DB::getInstance();
        $admin = $db->queryOne('SELECT id, username, nickname, email FROM admins WHERE id = ?', [$payload['uid']]);
        Response::success($admin);
    }

    public static function getToken() {
        $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if (preg_match('/Bearer\s+(.+)/i', $auth, $m)) return $m[1];
        return $_GET['token'] ?? '';
    }

    public static function requireAuth() {
        $token = self::getToken();
        $payload = JWT::decode($token);
        if (!$payload) Response::error('未授权，请先登录', 401);
        return $payload;
    }
}
