FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Ecom.Api/Ecom.Api.csproj Ecom.Api/
RUN dotnet restore Ecom.Api/Ecom.Api.csproj
COPY Ecom.Api/ Ecom.Api/
RUN dotnet publish Ecom.Api/Ecom.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled
WORKDIR /app
COPY --from=build /app .
USER app
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "Ecom.Api.dll"]
