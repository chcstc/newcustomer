FROM golang:1.23-alpine AS build

WORKDIR /app

COPY go.mod go.sum ./

RUN go mod download

COPY cmd ./cmd
COPY internal ./internal

RUN CGO_ENABLED=0 GOOS=linux go build -o /out/server ./cmd/server


FROM gcr.io/distroless/static:nonroot

WORKDIR /
COPY --from=build /out/server /server

EXPOSE 8080

USER nonroot:nonroot
ENTRYPOINT ["/server"]

