<?php
require_once __DIR__ . '/../core/DB.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../controllers/AuthController.php';

class EdgeController {
    public function index() {
        $db       = DB::getInstance();
        $deleted  = isset($_GET['deleted']) ? (int)$_GET['deleted'] : 0;
        $sourceId = (int)($_GET['source_id'] ?? 0);
        $targetId = (int)($_GET['target_id'] ?? 0);
        $page     = (int)($_GET['page'] ?? 0);
        $pageSize = max(1, min(100, (int)($_GET['page_size'] ?? 50)));

        $where  = ['e.is_deleted = ?'];
        $params = [$deleted];

        if ($sourceId) { $where[] = 'e.source_id = ?'; $params[] = $sourceId; }
        if ($targetId) { $where[] = 'e.target_id = ?'; $params[] = $targetId; }

        $whereStr = implode(' AND ', $where);

        // 不分页模式（向后兼容，page=0 时返回全部）
        if ($page <= 0) {
            $list = $db->query(
                "SELECT e.*, 
                        s.name as source_name, s.category_id as source_category,
                        t.name as target_name, t.category_id as target_category
                 FROM edges e
                 LEFT JOIN nodes s ON e.source_id = s.id
                 LEFT JOIN nodes t ON e.target_id = t.id
                 WHERE $whereStr
                 ORDER BY e.id DESC",
                $params
            );
            Response::success($list);
            return;
        }

        // 分页模式
        $totalRow = $db->queryOne("SELECT COUNT(*) as c FROM edges e WHERE $whereStr", $params);
        $total    = (int)$totalRow['c'];
        $offset   = ($page - 1) * $pageSize;

        $params[] = $pageSize;
        $params[] = $offset;
        $list = $db->query(
            "SELECT e.*, 
                    s.name as source_name, s.category_id as source_category,
                    t.name as target_name, t.category_id as target_category
             FROM edges e
             LEFT JOIN nodes s ON e.source_id = s.id
             LEFT JOIN nodes t ON e.target_id = t.id
             WHERE $whereStr
             ORDER BY e.id DESC
             LIMIT ? OFFSET ?",
            $params
        );

        Response::success([
            'list'      => $list,
            'total'     => $total,
            'page'      => $page,
            'page_size' => $pageSize,
        ]);
    }

    public function show($id) {
        $db   = DB::getInstance();
        $edge = $db->queryOne('SELECT * FROM edges WHERE id = ?', [$id]);
        if (!$edge) Response::error('关系不存在', 404);
        Response::success($edge);
    }

    public function store() {
        AuthController::requireAuth();
        $body     = json_decode(file_get_contents('php://input'), true) ?? [];
        $sourceId = (int)($body['source_id'] ?? 0);
        $targetId = (int)($body['target_id'] ?? 0);

        if (!$sourceId || !$targetId) Response::error('源节点和目标节点不能为空');
        if ($sourceId === $targetId)  Response::error('不能与自己建立关系');

        $db = DB::getInstance();
        // 检查节点存在
        $src = $db->queryOne('SELECT id FROM nodes WHERE id = ? AND is_deleted = 0', [$sourceId]);
        $tgt = $db->queryOne('SELECT id FROM nodes WHERE id = ? AND is_deleted = 0', [$targetId]);
        if (!$src || !$tgt) Response::error('节点不存在或已删除');

        $db->execute(
            'INSERT INTO edges (source_id, target_id, label, relation_type, strength, note, is_deleted, created_at, updated_at)
             VALUES (?,?,?,?,?,?,0,?,?)',
            [
                $sourceId, $targetId,
                trim($body['label']         ?? ''),
                trim($body['relation_type'] ?? 'default'),
                max(1, min(5, (int)($body['strength'] ?? 3))),
                trim($body['note']          ?? ''),
                time(), time(),
            ]
        );
        $id   = $db->lastInsertId();
        $edge = $db->queryOne('SELECT * FROM edges WHERE id = ?', [$id]);
        Response::success($edge, '创建成功');
    }

    public function update($id) {
        AuthController::requireAuth();
        $db   = DB::getInstance();
        $edge = $db->queryOne('SELECT * FROM edges WHERE id = ?', [$id]);
        if (!$edge) Response::error('关系不存在', 404);

        $body   = json_decode(file_get_contents('php://input'), true) ?? [];
        $fields = ['label','relation_type','strength','note'];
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
        $db->execute('UPDATE edges SET ' . implode(',', $sets) . ' WHERE id = ?', $params);

        $updated = $db->queryOne('SELECT * FROM edges WHERE id = ?', [$id]);
        Response::success($updated, '更新成功');
    }

    public function destroy($id) {
        AuthController::requireAuth();
        $db   = DB::getInstance();
        $edge = $db->queryOne('SELECT * FROM edges WHERE id = ?', [$id]);
        if (!$edge) Response::error('关系不存在', 404);

        $db->execute('UPDATE edges SET is_deleted = 1, updated_at = ? WHERE id = ?', [time(), $id]);
        Response::success(null, '删除成功');
    }

    public function forceDelete($id) {
        AuthController::requireAuth();
        $db   = DB::getInstance();
        $edge = $db->queryOne('SELECT * FROM edges WHERE id = ?', [$id]);
        if (!$edge) Response::error('关系不存在', 404);

        $db->execute('DELETE FROM edges WHERE id = ?', [$id]);
        Response::success(null, '永久删除成功');
    }
}
