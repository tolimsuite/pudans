FROM eclipse-temurin:25-jdk AS build

WORKDIR /workspace

COPY gradlew settings.gradle build.gradle gradle.properties ./
COPY gradle ./gradle
COPY platform ./platform
COPY api-docs ./api-docs
COPY appkernel ./appkernel

RUN chmod +x gradlew \
    && ./gradlew :appkernel:stageDistribution --no-daemon

RUN cp build/appkernel/*.jar /workspace/application.jar \
    && java -Djarmode=tools -jar /workspace/application.jar extract --layers --destination /workspace/extracted

FROM eclipse-temurin:25-jre

LABEL maintainer="pudans"

WORKDIR /application

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /workspace/extracted/dependencies/ ./
COPY --from=build /workspace/extracted/spring-boot-loader/ ./
COPY --from=build /workspace/extracted/snapshot-dependencies/ ./
COPY --from=build /workspace/extracted/application/ ./

ENV JVM_OPTS="" \
    PUDANS_WORK_DIR="/data/pudans" \
    SPRING_CONFIG_LOCATION="optional:classpath:/;optional:file:/data/pudans/" \
    TZ=Asia/Shanghai

RUN mkdir -p "$PUDANS_WORK_DIR" \
    && ln -sf /usr/share/zoneinfo/$TZ /etc/localtime \
    && echo "$TZ" > /etc/timezone

EXPOSE 8090

ENTRYPOINT ["sh", "-c", "exec java $JVM_OPTS -jar application.jar \"$@\"", "--"]
