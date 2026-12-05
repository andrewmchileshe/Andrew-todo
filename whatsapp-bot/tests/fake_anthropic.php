<?php
// Stand-in for api.anthropic.com during tests. Logs each request body.
$body = json_decode(file_get_contents('php://input'), true);
file_put_contents(__DIR__ . '/../data/test-requests.jsonl', json_encode($body) . "\n", FILE_APPEND);
header('Content-Type: application/json');
$msgs = $body['messages'];
$last = end($msgs);
$lastText = is_string($last['content']) ? $last['content'] : '';
$isToolResult = is_array($last['content']) && ($last['content'][0]['type'] ?? '') === 'tool_result';
$base = ['id' => 'msg_test', 'type' => 'message', 'role' => 'assistant', 'model' => $body['model'],
  'stop_details' => null, 'stop_sequence' => null,
  'usage' => ['input_tokens' => 10, 'output_tokens' => 5, 'cache_creation_input_tokens' => 0, 'cache_read_input_tokens' => 0]];
if ($isToolResult) {
    echo json_encode($base + ['stop_reason' => 'end_turn', 'content' => [['type' => 'text', 'text' => "Thanks! Your RFQ is with our sales team. Result was: " . $last['content'][0]['content']]]]);
} elseif (stripos($lastText, 'confirm') !== false) {
    echo json_encode($base + ['stop_reason' => 'tool_use', 'content' => [
        ['type' => 'text', 'text' => 'Submitting now.'],
        ['type' => 'tool_use', 'id' => 'toolu_1', 'name' => 'submit_rfq', 'input' => [
            'customer_name' => 'Test Customer', 'company' => 'Mopani QC Lab', 'email' => 'test@example.com',
            'delivery_location' => 'Kitwe', 'items' => [['description' => 'Whatman No.42 filter paper 125mm', 'quantity' => '10 boxes']]]]]]);
} elseif (stripos($lastText, 'person') !== false) {
    echo json_encode($base + ['stop_reason' => 'tool_use', 'content' => [
        ['type' => 'tool_use', 'id' => 'toolu_2', 'name' => 'handover_to_human', 'input' => ['reason' => 'Asked for a person', 'summary' => 'Wants to talk to sales.']]]]);
} else {
    echo json_encode($base + ['stop_reason' => 'end_turn', 'content' => [['type' => 'text', 'text' => 'Yes, we supply *filter paper*. Want me to start an RFQ?']]]);
}
