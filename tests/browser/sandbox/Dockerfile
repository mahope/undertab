# A disposable machine for the browser tests: both browsers, a virtual display and a keyboard.
FROM ubuntu:24.04
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
      ca-certificates curl unzip xz-utils xvfb fluxbox xdotool ffmpeg procps dbus fonts-dejavu-core fonts-noto-color-emoji \
 && rm -rf /var/lib/apt/lists/*
ARG VIVALDI=8.3.4191.64-1
RUN curl -fsSL "https://downloads.vivaldi.com/stable/vivaldi-stable_${VIVALDI}_amd64.deb" -o /tmp/vivaldi.deb \
 && apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends /tmp/vivaldi.deb \
 && rm -rf /tmp/vivaldi.deb /var/lib/apt/lists/*
ARG CHROME=159.0.8154.112
RUN curl -fsSL "https://storage.googleapis.com/chrome-for-testing-public/${CHROME}/linux64/chrome-linux64.zip" -o /tmp/chrome.zip \
 && unzip -q /tmp/chrome.zip -d /opt && rm /tmp/chrome.zip
ARG NODE=24.22.1
RUN curl -fsSL "https://nodejs.org/dist/v${NODE}/node-v${NODE}-linux-x64.tar.xz" | tar -xJ -C /usr/local --strip-components=1
RUN useradd -m -u 1001 tester && mkdir -p /tmp/.X11-unix && chmod 1777 /tmp/.X11-unix
USER tester
ENV VIVALDI=/usr/bin/vivaldi CHROME_FOR_TESTING=/opt/chrome-linux64/chrome
WORKDIR /work
