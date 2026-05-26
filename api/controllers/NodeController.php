<?php
require_once __DIR__ . '/../core/DB.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../controllers/AuthController.php';

class NodeController {
    public function index() {
        $db = DB::getInstance();
        $keyword    = trim($_GET['keyword'] ?? '');
        $categoryId = (int)($_GET['category_id'] ?? 0);
        $deleted    = isset($_GET['deleted']) ? (int)$_GET['deleted'] : 0;
        $page       = max(1, (int)($_GET['page'] ?? 1));
        $pageSize   = min(100, max(1, (int)($_GET['page_size'] ?? 50)));
        $offset     = ($page - 1) * $pageSize;

        $where  = ['n.is_deleted = ?'];
        $params = [$deleted];

        if ($keyword) {
            $where[]  = '(n.name LIKE ? OR n.company LIKE ? OR n.tags LIKE ?)';
            $kw       = "%$keyword%";
            $params[] = $kw;
            $params[] = $kw;
            $params[] = $kw;
        }
        if ($categoryId) {
            $where[]  = 'n.category_id = ?';
            $params[] = $categoryId;
        }

        $whereStr = implode(' AND ', $where);

        // 统计总数
        $totalRow = $db->queryOne("SELECT COUNT(*) as c FROM nodes n WHERE $whereStr", $params);
        $total    = $totalRow['c'];

        $params[] = $pageSize;
        $params[] = $offset;
        $list     = $db->query(
            "SELECT n.*, c.name as category_name, c.color as category_color 
             FROM nodes n 
             LEFT JOIN categories c ON n.category_id = c.id 
             WHERE $whereStr 
             ORDER BY n.id DESC 
             LIMIT ? OFFSET ?",
            $params
        );

        Response::success([
            'list'      => $list,
            'total'     => (int)$total,
            'page'      => $page,
            'page_size' => $pageSize,
        ]);
    }

    public function show($id) {
        $db   = DB::getInstance();
        $node = $db->queryOne(
            'SELECT n.*, c.name as category_name, c.color as category_color 
             FROM nodes n LEFT JOIN categories c ON n.category_id = c.id 
             WHERE n.id = ?',
            [$id]
        );
        if (!$node) Response::error('节点不存在', 404);
        Response::success($node);
    }

    public function store() {
        AuthController::requireAuth();
        $body = json_decode(file_get_contents('php://input'), true) ?? [];
        $name = trim($body['name'] ?? '');
        if (!$name) Response::error('姓名不能为空');

        $db = DB::getInstance();
        $db->execute(
            'INSERT INTO nodes (name, category_id, title, company, phone, email, wechat, avatar, note, tags, importance, x_pos, y_pos, is_deleted, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)',
            [
                $name,
                (int)($body['category_id'] ?? 0),
                trim($body['title']     ?? ''),
                trim($body['company']   ?? ''),
                trim($body['phone']     ?? ''),
                trim($body['email']     ?? ''),
                trim($body['wechat']    ?? ''),
                trim($body['avatar']    ?? ''),
                trim($body['note']      ?? ''),
                trim($body['tags']      ?? ''),
                max(1, min(5, (int)($body['importance'] ?? 3))),
                (float)($body['x_pos'] ?? 0),
                (float)($body['y_pos'] ?? 0),
                time(), time(),
            ]
        );
        $id   = $db->lastInsertId();
        $node = $db->queryOne('SELECT * FROM nodes WHERE id = ?', [$id]);
        Response::success($node, '创建成功');
    }

    public function update($id) {
        AuthController::requireAuth();
        $db   = DB::getInstance();
        $node = $db->queryOne('SELECT * FROM nodes WHERE id = ?', [$id]);
        if (!$node) Response::error('节点不存在', 404);

        $body   = json_decode(file_get_contents('php://input'), true) ?? [];
        $fields = ['name','category_id','title','company','phone','email','wechat','avatar','note','tags','importance','x_pos','y_pos'];
        $sets   = [];
        $params = [];

        foreach ($fields as $f) {
            if (array_key_exists($f, $body)) {
                $sets[]   = "$f = ?";
                $params[] = $body[$f];
            }
        }
        if (empty($sets)) Response::error('没有需要更新的字段');

        $sets[]   = 'updated_at = ?';
        $params[] = time();
        $params[] = $id;
        $db->execute('UPDATE nodes SET ' . implode(',', $sets) . ' WHERE id = ?', $params);

        $updated = $db->queryOne('SELECT * FROM nodes WHERE id = ?', [$id]);
        Response::success($updated, '更新成功');
    }

    public function destroy($id) {
        AuthController::requireAuth();
        $db   = DB::getInstance();
        $node = $db->queryOne('SELECT * FROM nodes WHERE id = ?', [$id]);
        if (!$node) Response::error('节点不存在', 404);

        // 软删除
        $db->execute('UPDATE nodes SET is_deleted = 1, updated_at = ? WHERE id = ?', [time(), $id]);
        Response::success(null, '已移入回收站');
    }

    public function restore($id) {
        AuthController::requireAuth();
        $db   = DB::getInstance();
        $node = $db->queryOne('SELECT * FROM nodes WHERE id = ? AND is_deleted = 1', [$id]);
        if (!$node) Response::error('节点不存在或未删除', 404);

        $db->execute('UPDATE nodes SET is_deleted = 0, updated_at = ? WHERE id = ?', [time(), $id]);
        Response::success(null, '恢复成功');
    }

    public function forceDelete($id) {
        AuthController::requireAuth();
        $db   = DB::getInstance();
        $node = $db->queryOne('SELECT * FROM nodes WHERE id = ?', [$id]);
        if (!$node) Response::error('节点不存在', 404);

        $db->execute('DELETE FROM edges WHERE source_id = ? OR target_id = ?', [$id, $id]);
        $db->execute('DELETE FROM nodes WHERE id = ?', [$id]);
        Response::success(null, '永久删除成功');
    }
}
