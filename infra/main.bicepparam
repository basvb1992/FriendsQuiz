using 'main.bicep'

param appName = readEnvironmentVariable('FRIENDSQUIZ_AZURE_APP')
param hostEntraClientId = readEnvironmentVariable('FRIENDSQUIZ_ENTRA_CLIENT_ID')
param hostObjectIds = readEnvironmentVariable('FRIENDSQUIZ_HOST_OBJECT_IDS')
param hostEntraClientSecret = readEnvironmentVariable('FRIENDSQUIZ_ENTRA_CLIENT_SECRET')
param castApplicationId = readEnvironmentVariable('FRIENDSQUIZ_CAST_APPLICATION_ID', '')
param backupEnabled = readEnvironmentVariable('FRIENDSQUIZ_BACKUP_ENABLED', 'false') == 'true'
