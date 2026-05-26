<?php
require_once __DIR__ . '/../core/DB.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/AuthController.php';

class AdminController {
    // 管理员列表
    public function index() {
        AuthController::requireAuth();
        $db = DB::getInstance();
        $list = $db->query('SELECT id, username, nickname, email, status, last_login_at, last_login_ip, created_at FROM admins ORDER BY id ASC');
        Response::success($list);
    }

    // 查看单个管理员
    public function show($id) {
        AuthController::requireAuth();
        $db = DB::getInstance();
        $admin = $db->queryOne('SELECT id, username, nickname, email, status, last_login_at, last_login_ip, created_at FROM admins WHERE id = ?', [(int)$id]);
        if (!$admin) Response::error('管理员不存在', 404);
        Response::success($admin);
    }

    // 创建管理员（默认密码 123321123）
    public function store() {
        AuthController::requireAuth();
        $body = json_decode(file_get_contents('php://input'), true) ?? [];
        $username = trim($body['username'] ?? '');
        $nickname = trim($body['nickname'] ?? '');
        $email    = trim($body['email'] ?? '');

        if (!$username) Response::error('用户名不能为空');
        if (mb_strlen($username) < 2) Response::error('用户名至少2个字符');
        if (!$nickname) $nickname = $username;

        $db = DB::getInstance();

        // 检查用户名是否已存在
        $exist = $db->queryOne('SELECT id FROM admins WHERE username = ?', [$username]);
        if ($exist) Response::error('用户名已存在');

        $passwordHash = password_hash('123321123', PASSWORD_DEFAULT);
        $now = time();

        $db->execute(
            'INSERT INTO admins (username, password, nickname, email, status, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
            [$username, $passwordHash, $nickname, $email, $now, $now]
        );

        $id = $db->lastInsertId();
        $admin = $db->queryOne('SELECT id, username, nickname, email, status, created_at FROM admins WHERE id = ?', [$id]);
        Response::success($admin, '管理员创建成功');
    }

    // 更新管理员
    public function update($id) {
        AuthController::requireAuth();
        $db = DB::getInstance();
        $admin = $db->queryOne('SELECT * FROM admins WHERE id = ?', [(int)$id]);
        if (!$admin) Response::error('管理员不存在', 404);

        $body = json_decode(file_get_contents('php://input'), true) ?? [];

        $fields = ['username', 'nickname', 'email', 'status'];
        $sets = [];
        $params = [];

        foreach ($fields as $f) {
            if (array_key_exists($f, $body)) {
                if ($f === 'username') {
                    $val = trim($body['username']);
                    // 检查用户名唯一性
                    $exist = $db->queryOne('SELECT id FROM admins WHERE username = ? AND id != ?', [$val, (int)$id]);
                    if ($exist) Response::error('用户名已存在');
                    $sets[] = 'username = ?';
                    $params[] = $val;
                } elseif ($f === 'status') {
                    $sets[] = 'status = ?';
                    $params[] = (int)$body['status'];
                } else {
                    $sets[] = "$f = ?";
                    $params[] = trim($body[$f]);
                }
            }
        }

        if (empty($sets)) Response::error('没有需要更新的字段');

        $sets[] = 'updated_at = ?';
        $params[] = time();
        $params[] = (int)$id;

        $db->execute('UPDATE admins SET ' . implode(',', $sets) . ' WHERE id = ?', $params);
        $updated = $db->queryOne('SELECT id, username, nickname, email, status, last_login_at, created_at FROM admins WHERE id = ?', [(int)$id]);
        Response::success($updated, '更新成功');
    }

    // 删除管理员
    public function destroy($id) {
        AuthController::requireAuth();
        $db = DB::getInstance();
        $admin = $db->queryOne('SELECT * FROM admins WHERE id = ?', [(int)$id]);
        if (!$admin) Response::error('管理员不存在', 404);

        // 防止删除自己
        $token = AuthController::getToken();
        $payload = JWT::decode($token);
        if ($payload && (int)$payload['uid'] === (int)$id) {
            Response::error('不能删除自己的账号');
        }

        $db->execute('DELETE FROM admins WHERE id = ?', [(int)$id]);
        Response::success(null, '删除成功');
    }

    // 重置密码（默认 123321123）
    public function resetPassword($id) {
        AuthController::requireAuth();
        $db = DB::getInstance();
        $admin = $db->queryOne('SELECT * FROM admins WHERE id = ?', [(int)$id]);
        if (!$admin) Response::error('管理员不存在', 404);

        $passwordHash = password_hash('123321123', PASSWORD_DEFAULT);
        $db->execute('UPDATE admins SET password = ?, updated_at = ? WHERE id = ?', [$passwordHash, time(), (int)$id]);
        Response::success(null, '密码已重置为 123321123');
    }
}
