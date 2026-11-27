package com.apexai.platform.common;

import org.springframework.data.domain.Page;

import java.util.List;
import java.util.function.Function;

public record PageResponse<T>(
    List<T> items,
    int page,
    int size,
    long totalElements,
    int totalPages,
    boolean hasNext
) {
    public static <E, T> PageResponse<T> from(Page<E> page, Function<E, T> mapper) {
        return new PageResponse<>(
            page.getContent().stream().map(mapper).toList(),
            page.getNumber(),
            page.getSize(),
            page.getTotalElements(),
            page.getTotalPages(),
            page.hasNext()
        );
    }

    public static <T> PageResponse<T> ofList(List<T> allItems, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 200);
        int from = safePage * safeSize;
        int total = allItems.size();
        List<T> slice = from >= total ? List.of() : allItems.subList(from, Math.min(total, from + safeSize));
        int totalPages = (int) Math.ceil((double) total / safeSize);
        return new PageResponse<>(slice, safePage, safeSize, total, totalPages, safePage + 1 < totalPages);
    }
}
