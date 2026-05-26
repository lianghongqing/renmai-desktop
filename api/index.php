<?php
// CORS Headers
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// 加载核心类
require_once __DIR__ . '/core/DB.php';
require_once __DIR__ . '/core/Response.php';
require_once __DIR__ . '/core/JWT.php';
require_once __DIR__ . '/controllers/AuthController.php';
require_once __DIR__ . '/controllers/CategoryController.php';
require_once __DIR__ . '/controllers/NodeController.php';
require_once __DIR__ . '/controllers/EdgeController.php';
require_once __DIR__ . '/controllers/AdminController.php';

// 解析路由
$requestUri    = $_SERVER['REQUEST_URI'] ?? '/';
$requestMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// 去掉 query string
$path = parse_url($requestUri, PHP_URL_PATH);
// 去掉 /api 前缀（Nginx转发后的路径）
$path = preg_replace('#^/api#', '', $path);
$path = rtrim($path, '/') ?: '/';

// 分割路径
$segments = array_values(array_filter(explode('/', $path)));

try {
    // POST /auth/login
    if ($requestMethod === 'POST' && $segments === ['auth', 'login']) {
        (new AuthController())->login();
    }

    // GET /auth/info
    elseif ($requestMethod === 'GET' && $segments === ['auth', 'info']) {
        (new AuthController())->info();
    }

    // ===== Categories =====
    elseif ($requestMethod === 'GET' && $segments === ['categories']) {
        (new CategoryController())->index();
    }
    elseif ($requestMethod === 'POST' && $segments === ['categories']) {
        (new CategoryController())->store();
    }
    elseif ($requestMethod === 'GET' && count($segments) === 2 && $segments[0] === 'categories') {
        (new CategoryController())->show((int)$segments[1]);
    }
    elseif ($requestMethod === 'PUT' && count($segments) === 2 && $segments[0] === 'categories') {
        (new CategoryController())->update((int)$segments[1]);
    }
    elseif ($requestMethod === 'DELETE' && count($segments) === 2 && $segments[0] === 'categories') {
        (new CategoryController())->destroy((int)$segments[1]);
    }

    // ===== Nodes =====
    elseif ($requestMethod === 'GET' && $segments === ['nodes']) {
        (new NodeController())->index();
    }
    elseif ($requestMethod === 'POST' && $segments === ['nodes']) {
        (new NodeController())->store();
    }
    elseif ($requestMethod === 'GET' && count($segments) === 2 && $segments[0] === 'nodes') {
        (new NodeController())->show((int)$segments[1]);
    }
    elseif ($requestMethod === 'PUT' && count($segments) === 2 && $segments[0] === 'nodes') {
        (new NodeController())->update((int)$segments[1]);
    }
    elseif ($requestMethod === 'DELETE' && count($segments) === 2 && $segments[0] === 'nodes') {
        (new NodeController())->destroy((int)$segments[1]);
    }
    elseif ($requestMethod === 'POST' && count($segments) === 3 && $segments[0] === 'nodes' && $segments[2] === 'restore') {
        (new NodeController())->restore((int)$segments[1]);
    }
    elseif ($requestMethod === 'DELETE' && count($segments) === 3 && $segments[0] === 'nodes' && $segments[2] === 'force') {
        (new NodeController())->forceDelete((int)$segments[1]);
    }

    // ===== Edges =====
    elseif ($requestMethod === 'GET' && $segments === ['edges']) {
        (new EdgeController())->index();
    }
    elseif ($requestMethod === 'POST' && $segments === ['edges']) {
        (new EdgeController())->store();
    }
    elseif ($requestMethod === 'GET' && count($segments) === 2 && $segments[0] === 'edges') {
        (new EdgeController())->show((int)$segments[1]);
    }
    elseif ($requestMethod === 'PUT' && count($segments) === 2 && $segments[0] === 'edges') {
        (new EdgeController())->update((int)$segments[1]);
    }
    elseif ($requestMethod === 'DELETE' && count($segments) === 2 && $segments[0] === 'edges') {
        (new EdgeController())->destroy((int)$segments[1]);
    }
    elseif ($requestMethod === 'DELETE' && count($segments) === 3 && $segments[0] === 'edges' && $segments[2] === 'force') {
        (new EdgeController())->forceDelete((int)$segments[1]);
    }

    // ===== Admins =====
    elseif ($requestMethod === 'GET' && $segments === ['admins']) {
        (new AdminController())->index();
    }
    elseif ($requestMethod === 'POST' && $segments === ['admins']) {
        (new AdminController())->store();
    }
    elseif ($requestMethod === 'GET' && count($segments) === 2 && $segments[0] === 'admins') {
        (new AdminController())->show((int)$segments[1]);
    }
    elseif ($requestMethod === 'PUT' && count($segments) === 2 && $segments[0] === 'admins') {
        (new AdminController())->update((int)$segments[1]);
    }
    elseif ($requestMethod === 'DELETE' && count($segments) === 2 && $segments[0] === 'admins') {
        (new AdminController())->destroy((int)$segments[1]);
    }
    elseif ($requestMethod === 'POST' && count($segments) === 3 && $segments[0] === 'admins' && $segments[2] === 'reset-password') {
        (new AdminController())->resetPassword((int)$segments[1]);
    }

    else {
        Response::error("接口不存在: $requestMethod $path", 404);
    }

} catch (Throwable $e) {
    Response::error('服务器错误: ' . $e->getMessage(), 500);
}
