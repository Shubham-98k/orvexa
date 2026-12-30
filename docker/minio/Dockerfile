# Build the upstream MinIO community release for the developer's architecture.
FROM golang:1.25-alpine AS build
ARG MINIO_RELEASE=RELEASE.2025-10-15T17-29-55Z
RUN go mod download -json github.com/minio/minio@${MINIO_RELEASE} > /tmp/module.json || (cat /tmp/module.json && exit 1)
RUN cd /go/pkg/mod/github.com/minio/minio@* && \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X github.com/minio/minio/cmd.Version=${MINIO_RELEASE}" -o /minio .

FROM alpine:3.23
COPY --from=build /minio /usr/local/bin/minio
ENTRYPOINT ["minio"]
