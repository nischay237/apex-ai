package com.apexai.platform.service;

import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

@Service
public class ExecutionStreamService {

    private final Map<UUID, List<SseEmitter>> emittersByExecution = new ConcurrentHashMap<>();

    public SseEmitter subscribe(UUID executionId) {
        SseEmitter emitter = new SseEmitter(15 * 60 * 1000L);
        emittersByExecution.computeIfAbsent(executionId, k -> new CopyOnWriteArrayList<>()).add(emitter);

        Runnable cleanup = () -> remove(executionId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(ex -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("connected").data(Map.of("executionId", executionId.toString())));
        } catch (IOException ex) {
            cleanup.run();
        }
        return emitter;
    }

    public void publish(UUID executionId, String eventName, Object payload) {
        List<SseEmitter> list = emittersByExecution.get(executionId);
        if (list == null || list.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(payload));
            } catch (Exception ex) {
                remove(executionId, emitter);
            }
        }
    }

    private void remove(UUID executionId, SseEmitter emitter) {
        List<SseEmitter> list = emittersByExecution.get(executionId);
        if (list != null) {
            list.remove(emitter);
            if (list.isEmpty()) {
                emittersByExecution.remove(executionId);
            }
        }
    }
}
