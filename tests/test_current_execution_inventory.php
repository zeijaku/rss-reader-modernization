<?php
declare(strict_types=1);

// Source-only review inventory. Do not execute discovered calls, print source
// text, read runtime state or imply that a lexical inventory proves safety.
$root = dirname(__DIR__);
$phpCount = 0;
$jsCount = 0;
$phpExecution = [];
$phpDynamic = [];
$sql = [];
$jsExecution = [];
$websocket = [];
$osCalls = ['exec','system','shell_exec','passthru','proc_open','popen','pcntl_exec'];
$dynamic = ['assert','create_function','call_user_func','call_user_func_array','forward_static_call','forward_static_call_array'];
foreach (['app','public'] as $area) {
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root . '/' . $area, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $file) {
        if (!$file->isFile() || $file->isLink()) { continue; }
        $path = $file->getPathname();
        $relative = substr($path, strlen($root) + 1);
        if (str_contains($relative, '/vendor/')) { continue; }
        if ($file->getExtension() === 'php') {
            $phpCount++;
            $tokens = token_get_all(file_get_contents($path));
            $prev = null;
            $line = 1;
            $backtick = false;
            foreach ($tokens as $i => $token) {
                $id = is_array($token) ? $token[0] : null;
                $value = is_array($token) ? $token[1] : $token;
                $line = is_array($token) ? $token[2] : $line;
                if ($id === T_EVAL) {
                    $phpExecution[] = [$relative,$line,'eval'];
                }
                if ($token === chr(96)) {
                    if (!$backtick) { $phpExecution[] = [$relative,$line,'backtick']; }
                    $backtick = !$backtick;
                }
                if (in_array($id,[T_STRING,T_NAME_FULLY_QUALIFIED,T_NAME_QUALIFIED,T_VARIABLE],true)) {
                    $name = strtolower(ltrim($value,'\\'));
                    $j = $i + 1;
                    while (isset($tokens[$j]) && is_array($tokens[$j]) && in_array($tokens[$j][0],[T_WHITESPACE,T_COMMENT,T_DOC_COMMENT],true)) { $j++; }
                    $method = in_array($prev,[T_OBJECT_OPERATOR,T_NULLSAFE_OBJECT_OPERATOR,T_DOUBLE_COLON],true);
                    if (($tokens[$j] ?? null) === '(' && $prev !== T_FUNCTION) {
                        if (!$method && in_array($name,$osCalls,true)) {
                            $phpExecution[] = [$relative,$line,$name];
                        }
                        if (!$method && (in_array($name,$dynamic,true) || $id === T_VARIABLE)) {
                            $phpDynamic[] = [$relative,$line,$id === T_VARIABLE ? 'variable-call' : $name];
                        }
                        if ($method && in_array($name,['prepare','query','exec'],true)) {
                            $sql[$relative][$name] = ($sql[$relative][$name] ?? 0) + 1;
                        }
                    }
                }
                $line += substr_count($value,"\n");
                if (!in_array($id,[T_WHITESPACE,T_COMMENT,T_DOC_COMMENT],true)) {
                    $prev = $id ?? $token;
                }
            }
        } elseif (str_starts_with($relative,'public/js/') && $file->getExtension() === 'js' && !str_ends_with($relative,'.min.js')) {
            $jsCount++;
            $text = file_get_contents($path);
            foreach ([
                'eval'=>'/\beval\s*\(/',
                'Function'=>'/\b(?:new\s+)?Function\s*\(/',
                'string-timer'=>'/\bset(?:Timeout|Interval)\s*\(\s*["\x27]/',
            ] as $label=>$pattern) {
                preg_match_all($pattern,$text,$matches,PREG_OFFSET_CAPTURE);
                foreach ($matches[0] as [$match,$offset]) {
                    $jsExecution[] = [$relative,1+substr_count(substr($text,0,$offset),"\n"),$label];
                }
            }
            preg_match_all('/\b(?:new\s+WebSocket\s*\(|wss?:\/\/)/i',$text,$matches,PREG_OFFSET_CAPTURE);
            foreach ($matches[0] as [$match,$offset]) {
                $websocket[] = [$relative,1+substr_count(substr($text,0,$offset),"\n"),'websocket-candidate'];
            }
        }
    }
}
ksort($sql);
foreach ($sql as &$counts) { ksort($counts); } unset($counts);
sort($phpExecution); sort($phpDynamic); sort($jsExecution); sort($websocket);
echo 'D5_EXECUTION_INVENTORY ' . json_encode([
    'php_files'=>$phpCount,'js_files'=>$jsCount,'php_execution'=>$phpExecution,
    'php_dynamic_calls'=>$phpDynamic,'js_execution_candidates'=>$jsExecution,
    'js_websocket_candidates'=>$websocket,'php_method_query_inventory'=>$sql,
],JSON_THROW_ON_ERROR) . PHP_EOL;
if ($phpCount === 0 || $jsCount === 0) { throw new RuntimeException('Source inventory is empty'); }
echo "PASS: first-party source execution and query inventory generated\n";
