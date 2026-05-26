<?php
require_once __DIR__ . '/../core/DB.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../controllers/AuthController.php';

class CategoryController {
    public function index() {
        $db = DB::getInstance();
        $list = $db->query('SELECT * FROM categories ORDER BY sort ASC, id ASC');
        Response::success($list);
    }

    public function show($id) {
        $db = DB::getInstance();
        $item = $db->queryOne('SELECT * FROM categories WHERE id = ?', [$id]);
        if (!$item) Response::error('分类不存在', 404);
        Response::success($item);
    }

    public function store() {
        AuthController::requireAuth();
        $body = json_decode(file_get_contents('php://input'), true) ?? [];
        $name      = trim($body['name'] ?? '');
        $parent_id = (int)($body['parent_id'] ?? 0);
        $color     = trim($body['color'] ?? '#409EFF');
        $icon      = trim($body['icon'] ?? '');
        $sort      = (int)($body['sort'] ?? 0);

        if (!$name) Response::error('分类名称不能为空');

        $db = DB::getInstance();
        $db->execute(
            'INSERT INTO categories (name, parent_id, color, icon, sort, status, created_at, updated_at) VALUES (?,?,?,?,?,1,?,?)',
            [$name, $parent_id, $color, $icon, $sort, time(), time()]
        );
        $id = $db->lastInsertId();
        $item = $db->queryOne('SELECT * FROM categories WHERE id = ?', [$id]);
        Response::success($item, '创建成功');
    }

    public function update($id) {
        AuthController::requireAuth();
        $db = DB::getInstance();
        $item = $db->queryOne('SELECT * FROM categories WHERE id = ?', [$id]);
        if (!$item) Response::error('分类不存在', 404);

        $body = json_decode(file_get_contents('php://input'), true) ?? [];
        $name      = isset($body['name'])      ? trim($body['name'])      : $item['name'];
        $parent_id = isset($body['parent_id']) ? (int)$body['parent_id'] : $item['parent_id'];
        $color     = isset($body['color'])     ? trim($body['color'])     : $item['color'];
        $icon      = isset($body['icon'])      ? trim($body['icon'])      : $item['icon'];
        $sort      = isset($body['sort'])      ? (int)$body['sort']       : $item['sort'];
        $status    = isset($body['status'])    ? (int)$body['status']     : $item['status'];

        $db->execute(
            'UPDATE categories SET name=?, parent_id=?, color=?, icon=?, sort=?, status=?, updated_at=? WHERE id=?',
            [$name, $parent_id, $color, $icon, $sort, $status, time(), $id]
        );
        $updated = $db->queryOne('SELECT * FROM categories WHERE id = ?', [$id]);
        Response::success($updated, '更新成功');
    }

    public function destroy($id) {
        AuthController::requireAuth();
        $db = DB::getInstance();
        $item = $db->queryOne('SELECT * FROM categories WHERE id = ?', [$id]);
        if (!$item) Response::error('分类不存在', 404);

        // 检查是否有节点使用此分类
        $count = $db->queryOne('SELECT COUNT(*) as c FROM nodes WHERE category_id = ? AND is_deleted = 0', [$id]);
        if ($count['c'] > 0) Response::error('该分类下存在人脉节点，无法删除');

        $db->execute('DELETE FROM categories WHERE id = ?', [$id]);
        Response::success(null, '删除成功');
    }
}
